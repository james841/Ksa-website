import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/*
 * Gathers one learner's workbook and turns it into the document they download.
 *
 * The shape follows the course author's own Word file: for each lesson, the
 * practice question with what the learner chose and why, then their inquiry
 * fields, then the review line. The difference is that the answers are already
 * in it, because they were written on the lesson page as the learner worked.
 *
 * Anything left blank is still printed, with a thin rule where the answer goes,
 * so a half-finished workbook prints as a usable paper worksheet rather than a
 * document with holes in it.
 */
export type WorkbookLesson = {
  code: string | null;
  title: string;
  unit: string;
  outcome: string | null;
  question: string | null;
  options: string[];
  task: string | null;
  choice: number | null;
  answer: string;
  intro: string | null;
  fields: { label: string; help?: string; value: string }[];
  review: string | null;
};

export type WorkbookDoc = {
  courseTitle: string;
  learner: string;
  lessons: WorkbookLesson[];
  /** Which slice this is, for the filename and the heading. */
  scope: string;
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

  const answers = await db
    .select()
    .from(schema.lessonAnswers)
    .where(and(eq(schema.lessonAnswers.userId, opts.userId), inArray(schema.lessonAnswers.lessonId, wanted.map((l) => l.id))));
  const byLesson = new Map(answers.map((a) => [a.lessonId, a]));

  // A unit is ordered by its lessons, so keep the course's own order throughout.
  const ordered = modules.flatMap((m) => wanted.filter((l) => l.moduleId === m.id));

  return {
    courseTitle: course.title,
    learner: opts.learnerName,
    scope,
    lessons: ordered.map((l) => {
      const a = byLesson.get(l.id);
      const stored = a?.fields ?? {};
      return {
        code: l.code,
        title: l.title,
        unit: modules.find((m) => m.id === l.moduleId)?.title ?? "",
        outcome: l.outcome,
        question: l.practice?.question ?? null,
        options: l.practice?.options ?? [],
        task: l.practice?.task ?? null,
        choice: a?.choice ?? null,
        answer: a?.answer ?? "",
        intro: l.workbook?.intro ?? null,
        fields: (l.workbook?.fields ?? []).map((f) => ({
          label: f.label,
          ...(f.help ? { help: f.help } : {}),
          value: stored[f.key] ?? "",
        })),
        review: l.workbook?.review ?? null,
      };
    }),
  };
}

/** A filename a person can find again later. */
export function workbookFilename(doc: WorkbookDoc, ext: string) {
  const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${safe(doc.scope)}-workbook-${safe(doc.learner)}.${ext}`;
}
