import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { portfolioFeeCents, portfolioFeeEnabled } from "@/lib/payments/payfast";

/*
 * Gathers one learner's workbook and turns it into the document they download.
 *
 * The workbook holds the learner's own inquiry and nothing else. The practice
 * questions are not in it: those are answered on the lesson page, where the
 * feedback is, and reprinting them here only buried the learner's own writing
 * under course material they already have.
 *
 * Anything left blank is still printed, with a thin rule where the answer goes,
 * so a half-finished workbook prints as a usable paper worksheet rather than a
 * document with holes in it.
 *
 * The whole portfolio is held back until the learner reaches the final unit.
 * Until then they see the unit they are working in and a locked outline of the
 * rest: enough to check what they just wrote, not the finished document. That
 * is decided here rather than in the page, so the download route and the page
 * cannot disagree, and so locked writing is never sent to the browser at all.
 */
export type WorkbookLesson = {
  code: string | null;
  title: string;
  unit: string;
  moduleId: string;
  outcome: string | null;
  intro: string | null;
  fields: { label: string; help?: string; value: string }[];
  review: string | null;
  /** Held back until the portfolio unlocks: the writing is not included. */
  locked: boolean;
  /** Counts survive locking, so progress can be shown without the content. */
  written: number;
  total: number;
};

export type WorkbookDoc = {
  courseTitle: string;
  learner: string;
  lessons: WorkbookLesson[];
  /** Which slice this is, for the filename and the heading. */
  scope: string;
  /** The whole portfolio is readable and downloadable. */
  unlocked: boolean;
  /** The unit shown in full while the rest is locked, as "Unit 3", and its title. */
  previewUnit: string | null;
  previewUnitTitle: string;
  /** Where the portfolio unlocks, as "Unit 8", and that unit's own title. */
  finalUnit: string;
  finalUnitTitle: string;
  /** How far off the unlock is, in lessons. */
  lessonsToUnlock: number;
  /** Fields written and fields in total, across everything. */
  written: number;
  total: number;
  /** The fee for the finished document, in cents; 0 when there is none. */
  feeCents: number;
  /** The fee has been paid, or there is none to pay. */
  feePaid: boolean;
  /** Reached the last unit and settled the fee: the file can be downloaded. */
  downloadable: boolean;
};

/**
 * `lessonId` builds one lesson, `moduleId` one unit, and neither builds the
 * whole course. Only lessons the learner can actually open are included.
 */
export async function buildWorkbook(opts: {
  courseId: string;
  userId: string;
  learnerName: string;
  lessonId?: string;
  moduleId?: string;
}): Promise<WorkbookDoc | null> {
  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.id, opts.courseId)).limit(1);
  if (!course) return null;

  const modules = await db
    .select()
    .from(schema.courseModules)
    .where(eq(schema.courseModules.courseId, course.id))
    .orderBy(asc(schema.courseModules.position));

  const lessons = await db
    .select()
    .from(schema.lessons)
    .where(and(eq(schema.lessons.courseId, course.id), eq(schema.lessons.published, true)))
    .orderBy(asc(schema.lessons.position));

  let wanted = lessons;
  let scope = "whole course";
  if (opts.lessonId) {
    wanted = lessons.filter((l) => l.id === opts.lessonId);
    scope = wanted[0]?.code ?? "lesson";
  } else if (opts.moduleId) {
    wanted = lessons.filter((l) => l.moduleId === opts.moduleId);
    scope = modules.find((m) => m.id === opts.moduleId)?.title ?? "unit";
  }
  if (!wanted.length) return null;

  /*
   * Reading the finished portfolio is earned by reaching the last unit.
   * Downloading it is paid for, when a fee is set. They are deliberately
   * separate: a learner can always see their own writing.
   */
  const feeCents = portfolioFeeEnabled() ? portfolioFeeCents() : 0;
  const settled = feeCents
    ? await db
        .select({ id: schema.payments.id })
        .from(schema.payments)
        .where(
          and(
            eq(schema.payments.courseId, course.id),
            eq(schema.payments.userId, opts.userId),
            eq(schema.payments.purpose, "portfolio"),
            eq(schema.payments.status, "paid"),
          ),
        )
        .limit(1)
    : [];
  const feePaid = feeCents === 0 || settled.length > 0;

  const [answers, done] = await Promise.all([
    db
      .select()
      .from(schema.lessonAnswers)
      .where(and(eq(schema.lessonAnswers.userId, opts.userId), eq(schema.lessonAnswers.courseId, course.id))),
    db
      .select({ lessonId: schema.lessonProgress.lessonId })
      .from(schema.lessonProgress)
      .where(and(eq(schema.lessonProgress.userId, opts.userId), eq(schema.lessonProgress.courseId, course.id))),
  ]);
  const byLesson = new Map(answers.map((a) => [a.lessonId, a]));
  const completed = new Set(done.map((r) => r.lessonId));

  // A unit is ordered by its lessons, so keep the course's own order throughout.
  const ordered = modules.flatMap((m) => wanted.filter((l) => l.moduleId === m.id));
  const allOrdered = modules.flatMap((m) => lessons.filter((l) => l.moduleId === m.id));

  const hasWork = (lessonId: string) => {
    const a = byLesson.get(lessonId);
    return Object.values(a?.fields ?? {}).some((v) => (v ?? "").trim());
  };

  /*
   * Reaching the final unit is what unlocks the portfolio. A learner has
   * reached it once everything before it is complete, or once they have
   * finished anything inside it, so working out of order cannot lock someone
   * out of their own writing.
   */
  const finalModule = modules.at(-1);
  const before = finalModule ? allOrdered.filter((l) => l.moduleId !== finalModule.id) : allOrdered;
  const outstanding = before.filter((l) => !completed.has(l.id));
  const startedFinal = finalModule ? allOrdered.some((l) => l.moduleId === finalModule.id && (completed.has(l.id) || hasWork(l.id))) : false;
  const unlocked = outstanding.length === 0 || startedFinal;

  /*
   * The sneak peek: the furthest unit the learner has actually worked in, so
   * what they see is the page they just came from rather than Unit 1 again.
   */
  const reachedIds = allOrdered.filter((l) => completed.has(l.id) || hasWork(l.id)).map((l) => l.moduleId);
  const previewModuleId = reachedIds.at(-1) ?? modules[0]?.id ?? null;
  const previewIndex = modules.findIndex((m) => m.id === previewModuleId);
  const previewModule = previewIndex >= 0 ? modules[previewIndex] : null;

  let written = 0;
  let total = 0;

  const built = ordered.map((l): WorkbookLesson => {
    const stored = byLesson.get(l.id)?.fields ?? {};
    const all = (l.workbook?.fields ?? []).map((f) => ({
      label: f.label,
      ...(f.help ? { help: f.help } : {}),
      value: stored[f.key] ?? "",
    }));
    const filled = all.filter((f) => f.value.trim()).length;
    written += filled;
    total += all.length;
    const locked = !unlocked && l.moduleId !== previewModuleId;
    return {
      code: l.code,
      title: l.title,
      unit: modules.find((m) => m.id === l.moduleId)?.title ?? "",
      moduleId: l.moduleId,
      outcome: locked ? null : l.outcome,
      intro: locked ? null : (l.workbook?.intro ?? null),
      // Locked writing never leaves the server, not even inside the markup.
      fields: locked ? [] : all,
      review: locked ? null : (l.workbook?.review ?? null),
      locked,
      written: filled,
      total: all.length,
    };
  });

  return {
    courseTitle: course.title,
    learner: opts.learnerName,
    scope,
    lessons: built,
    unlocked,
    previewUnit: unlocked || !previewModule ? null : `Unit ${previewIndex + 1}`,
    previewUnitTitle: previewModule?.title ?? "",
    // "Unit 8" is what a learner recognises; the title alone reads as a phrase
    // in the middle of a sentence rather than as a place in the course.
    finalUnit: modules.length ? `Unit ${modules.length}` : "the final unit",
    finalUnitTitle: finalModule?.title ?? "",
    lessonsToUnlock: outstanding.length,
    written,
    total,
    feeCents,
    feePaid,
    downloadable: unlocked && feePaid,
  };
}

/** A filename a person can find again later. */
export function workbookFilename(doc: WorkbookDoc, ext: string) {
  const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${safe(doc.scope)}-workbook-${safe(doc.learner)}.${ext}`;
}
