import "server-only";
import { entryCount, entryTitle, groupFields, subKey } from "@/lib/workbook/fields";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { paymentsEnabled } from "@/lib/payments/payfast";
import { portfolioIsPaid, portfolioPrice } from "@/lib/payments/portfolio-price";

/*
 * Gathers one learner's workbook and turns it into the document they download.
 *
 * The portfolio holds the learner's own writing and nothing else. That means
 * three things, because the course asks them to write in three places: the
 * workbook fields, the practice stages that are answered in writing, and the
 * clinic. All three are their own work and all three belong in the document
 * they pay to keep.
 *
 * The practice QUESTIONS are still not in it, nor which option anyone ticked.
 * Those are course material with feedback attached, answered on the lesson
 * page where the feedback is, and reprinting them buried the learner's own
 * writing underneath. The distinction is deliberate: their words are in, the
 * course's words are not.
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
export type WorkbookEntry = {
  label: string;
  help?: string;
  value: string;
  /**
   * A field whose boxes repeat -- a search log, the portfolio audit, the
   * departure brief -- arrives as its entries rather than one value, so the
   * document can set each entry out as its own block instead of running them
   * together into a paragraph.
   */
  entries?: { title: string; boxes: { label: string; value: string }[] }[];
};

/** One clinic case the learner worked through, with their own writing on it. */
export type WorkbookClinicCase = {
  /** The topic they were given to diagnose. */
  patient: string;
  /** Which route through the clinic it belongs to, in the author's words. */
  route: string | null;
  /** Whether they wrote their own attempt or opened the worked example. */
  openedExample: boolean;
  entries: WorkbookEntry[];
};

export type WorkbookLesson = {
  code: string | null;
  title: string;
  unit: string;
  moduleId: string;
  outcome: string | null;
  intro: string | null;
  fields: WorkbookEntry[];
  /** What they wrote on the practice stages that are answered in writing. */
  practice: WorkbookEntry[];
  /** What they wrote in the clinic, case by case. */
  clinic: WorkbookClinicCase[];
  review: string | null;
  /** Held back until the portfolio unlocks: the writing is not included. */
  locked: boolean;
  /** Counts survive locking, so progress can be shown without the content. */
  written: number;
  total: number;
  /** Pieces of practice and clinic writing, so a locked lesson can still say
   * that the work is saved without showing any of it. */
  extra: number;
};

export type WorkbookDoc = {
  courseTitle: string;
  learner: string;
  lessons: WorkbookLesson[];
  /** Which slice this is, for the filename and the heading. */
  scope: string;
  /** The whole portfolio is readable and downloadable: it has been paid for. */
  unlocked: boolean;
  /** They have worked through to the last unit. Says nothing about access. */
  reachedEnd: boolean;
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
  /** Pieces of practice and clinic writing across the whole course. */
  extra: number;
  /** The fee for the finished document, in cents; 0 when there is none. */
  feeCents: number;
  /** The fee has been paid, or there is none to pay. */
  feePaid: boolean;
  /** What the learner is quoted, and in what currency. */
  quotedCents: number;
  quotedCurrency: string;
  /** True when the quote is converted to rand to be charged. */
  priceConverted: boolean;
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
   * What this learner pays, which depends on where they said they live. The
   * country comes from their own profile answer; nobody's location is guessed
   * from an address or an email.
   */
  const [profile] = await db
    .select({ answers: schema.learnerProfiles.answers })
    .from(schema.learnerProfiles)
    .where(eq(schema.learnerProfiles.userId, opts.userId))
    .limit(1);
  const price = portfolioPrice(profile?.answers?.country);
  const feeCents = paymentsEnabled() && portfolioIsPaid() ? price.chargeCents : 0;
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
    // Any writing at all counts, including the clinic and the written practice
    // stages, so a unit the learner really worked in is never passed over.
    return Object.entries(a?.fields ?? {}).some(([k, v]) => k !== "" && !/^activity\.\d+$/.test(k) && (v ?? "").trim());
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
  /*
   * Payment is what opens the consolidated portfolio now, not progress.
   *
   * The client's access model gives every learner their own lesson records and
   * an overview of the whole thing for nothing, and keeps the portfolio pulled
   * together, and its export, for those who pay. Reaching the last unit no
   * longer unlocks anything by itself, so the two values below are kept only
   * for what they still say truthfully: how far through the course they are.
   */
  const reachedEnd = outstanding.length === 0 || startedFinal;
  const unlocked = feePaid;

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
  let extra = 0;

  const built = ordered.map((l): WorkbookLesson => {
    const stored = byLesson.get(l.id)?.fields ?? {};
    const all = (l.workbook?.fields ?? []).map((f): WorkbookEntry => {
      if (f.kind !== "group") {
        return { label: f.label, ...(f.help ? { help: f.help } : {}), value: stored[f.key] ?? "" };
      }
      /*
       * Only entries the learner actually wrote in are carried. A fourteen-row
       * audit with two rows done belongs in the portfolio as two rows, not as
       * twelve empty headings.
       */
      const subs = groupFields(f);
      const entries = Array.from({ length: entryCount(f, stored) }, (_, i) => ({
        title: entryTitle(f, i),
        boxes: subs
          .map((sf) => ({ label: sf.label, value: (stored[subKey(f.key, i, sf.key)] ?? "").trim() }))
          .filter((b) => b.value),
      })).filter((e) => e.boxes.length);
      return {
        label: f.label,
        ...(f.help ? { help: f.help } : {}),
        // Kept non-empty when anything was written, so the counts below read true.
        value: entries.length ? " " : "",
        entries,
      };
    });
    const filled = all.filter((f) => f.value.trim()).length;
    written += filled;
    total += all.length;

    /*
     * The practice stages that ask for writing. Keyed by stage and field, which
     * is how saveActivityProgress stores them. Only stages the lesson actually
     * declares are read, and only ones with something in them are kept: an
     * empty practice box is not a hole in the document the way an empty
     * workbook field is, because nobody prints it to write on by hand.
     */
    const practice: WorkbookEntry[] = [];
    (l.practice?.activity?.stages ?? []).forEach((stage, i) => {
      for (const f of stage.write ?? []) {
        const value = (stored[`activity.${i}.${f.key}`] ?? "").trim();
        if (value) practice.push({ label: f.label, ...(f.help ? { help: f.help } : {}), value });
      }
    });

    /*
     * The clinic, case by case, in the author's own order. A case the learner
     * never touched is left out entirely rather than printed empty, so the
     * portfolio shows the cases they worked rather than all eighteen.
     */
    const clinicFields = [...(l.clinic?.attemptFields ?? []), ...(l.clinic?.reflectionFields ?? [])];
    const clinic: WorkbookClinicCase[] = [];
    for (const c of l.clinic?.cases ?? []) {
      const entries = clinicFields
        .map((f) => ({ label: f.label, value: (stored[`clinic.${c.id}.${f.key}`] ?? "").trim() }))
        .filter((e) => e.value);
      if (!entries.length) continue;
      clinic.push({
        patient: c.patient,
        route: l.clinic?.routes.find((r) => r.code === c.route)?.name ?? null,
        openedExample: stored[`clinic.${c.id}.mode`] === "worked_example",
        entries,
      });
    }

    const extraHere = practice.length + clinic.reduce((n, c) => n + c.entries.length, 0);
    extra += extraHere;

    // Until it is paid for, every lesson is overview-only: headings and counts
    // leave the server, the writing itself does not.
    const locked = !unlocked;
    return {
      code: l.code,
      title: l.title,
      unit: modules.find((m) => m.id === l.moduleId)?.title ?? "",
      moduleId: l.moduleId,
      outcome: locked ? null : l.outcome,
      intro: locked ? null : (l.workbook?.intro ?? null),
      // Locked writing never leaves the server, not even inside the markup.
      fields: locked ? [] : all,
      practice: locked ? [] : practice,
      clinic: locked ? [] : clinic,
      review: locked ? null : (l.workbook?.review ?? null),
      locked,
      written: filled,
      total: all.length,
      extra: extraHere,
    };
  });

  return {
    courseTitle: course.title,
    learner: opts.learnerName,
    scope,
    lessons: built,
    unlocked,
    reachedEnd,
    previewUnit: unlocked || !previewModule ? null : `Unit ${previewIndex + 1}`,
    previewUnitTitle: previewModule?.title ?? "",
    // "Unit 8" is what a learner recognises; the title alone reads as a phrase
    // in the middle of a sentence rather than as a place in the course.
    finalUnit: modules.length ? `Unit ${modules.length}` : "the final unit",
    finalUnitTitle: finalModule?.title ?? "",
    lessonsToUnlock: outstanding.length,
    written,
    total,
    extra,
    feeCents,
    feePaid,
    /** What the learner is quoted, which may not be the currency charged. */
    quotedCents: price.quotedCents,
    quotedCurrency: price.quotedCurrency,
    priceConverted: price.converted,
    downloadable: unlocked && feePaid,
  };
}

/** A filename a person can find again later. */
export function workbookFilename(doc: WorkbookDoc, ext: string) {
  const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${safe(doc.scope)}-workbook-${safe(doc.learner)}.${ext}`;
}
