import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { unansweredCount } from "@/lib/workbook/fields";

/** Loads a course for the learning player and works out what this user may see. */
export async function getCourseForLearner(slug: string, user: SessionUser | null) {
  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.slug, slug)).limit(1);
  if (!course) return null;
  const isAdmin = can(user?.staffRole, "courses");
  if (course.status !== "published" && !isAdmin) return null;

  const [modules, lessons, enrollment] = await Promise.all([
    db.select().from(schema.courseModules).where(eq(schema.courseModules.courseId, course.id)).orderBy(asc(schema.courseModules.position)),
    db
      .select({
        id: schema.lessons.id,
        moduleId: schema.lessons.moduleId,
        title: schema.lessons.title,
        durationMinutes: schema.lessons.durationMinutes,
        isPreview: schema.lessons.isPreview,
        position: schema.lessons.position,
        published: schema.lessons.published,
        // Only the field keys are wanted, to see whether the workbook is
        // filled in, but jsonb comes back whole.
        workbook: schema.lessons.workbook,
      })
      .from(schema.lessons)
      .where(and(eq(schema.lessons.courseId, course.id), isAdmin ? undefined : eq(schema.lessons.published, true)))
      .orderBy(asc(schema.lessons.position)),
    user
      ? db
          .select()
          .from(schema.enrollments)
          .where(and(eq(schema.enrollments.courseId, course.id), eq(schema.enrollments.userId, user.id)))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  const completed = user
    ? new Set(
        (
          await db
            .select({ lessonId: schema.lessonProgress.lessonId })
            .from(schema.lessonProgress)
            .where(and(eq(schema.lessonProgress.userId, user.id), eq(schema.lessonProgress.courseId, course.id)))
        ).map((r) => r.lessonId),
      )
    : new Set<string>();

  const ordered = modules.flatMap((m) => lessons.filter((l) => l.moduleId === m.id));
  const hasAccess = isAdmin || !!enrollment;

  /*
   * The workbook gate.
   *
   * A lesson opens once every lesson before it has its workbook filled in.
   * The course is a portfolio built one lesson at a time, so arriving at
   * Unit 4 with Units 1 to 3 empty leaves nothing to work from.
   *
   * A lesson with no workbook fields is already satisfied, and so is every
   * lesson for an admin, who has to be able to look at the course without
   * writing a portfolio of their own.
   */
  const written = user
    ? await db
        .select({ lessonId: schema.lessonAnswers.lessonId, fields: schema.lessonAnswers.fields })
        .from(schema.lessonAnswers)
        .where(and(eq(schema.lessonAnswers.userId, user.id), eq(schema.lessonAnswers.courseId, course.id)))
    : [];
  const byLesson = new Map(written.map((w) => [w.lessonId, w.fields ?? {}]));

  const workbookDone = new Set(
    ordered
      .filter((l) => {
        if (!(l.workbook?.fields ?? []).length) return true;
        // Groups count as one field, however many boxes they hold.
        return unansweredCount(l.workbook, byLesson.get(l.id) ?? {}) === 0;
      })
      .map((l) => l.id),
  );

  // Nobody is gated out of the free preview lessons: without an enrolment
  // there is nowhere to save a workbook in the first place.
  const locked = new Set<string>();
  if (!isAdmin && hasAccess) {
    let blocked = false;
    for (const l of ordered) {
      if (blocked) locked.add(l.id);
      else if (!workbookDone.has(l.id)) blocked = true;
    }
  }

  return {
    course,
    enrollment,
    hasAccess,
    completed,
    ordered,
    /** Lessons whose workbook is filled in, or that have no workbook. */
    workbookDone,
    /** Lessons that cannot be opened yet, because an earlier workbook is empty. */
    locked,
    modules: modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.moduleId === m.id) })),
  };
}

export async function getLessonContent(lessonId: string, userId?: string) {
  const [lesson] = await db.select().from(schema.lessons).where(eq(schema.lessons.id, lessonId)).limit(1);
  if (!lesson) return null;
  // What this person wrote last time they attempted the practice question.
  const [answer] = userId
    ? await db
        .select({ answer: schema.lessonAnswers.answer, choice: schema.lessonAnswers.choice, fields: schema.lessonAnswers.fields })
        .from(schema.lessonAnswers)
        .where(and(eq(schema.lessonAnswers.lessonId, lessonId), eq(schema.lessonAnswers.userId, userId)))
        .limit(1)
    : [];
  const resources = await db
    .select({ id: schema.lessonResources.id, label: schema.lessonResources.label, allowDownload: schema.lessonResources.allowDownload, mime: schema.media.mimeType, size: schema.media.size })
    .from(schema.lessonResources)
    .innerJoin(schema.media, eq(schema.media.id, schema.lessonResources.mediaId))
    .where(eq(schema.lessonResources.lessonId, lessonId));
  return { lesson, resources, answer: answer ?? null };
}

export async function getUserCourseIds(userId: string) {
  const rows = await db.select({ courseId: schema.enrollments.courseId }).from(schema.enrollments).where(eq(schema.enrollments.userId, userId));
  return rows.map((r) => r.courseId);
}

export { inArray };

/**
 * A learner's evaluation of a course, if they have sent one.
 *
 * Kept out of getCourseForLearner on purpose: it is needed on one page at the
 * very end of the course, and that is no reason to query it on every lesson.
 */
export async function getCourseEvaluation(userId: string, courseId: string) {
  const [row] = await db
    .select({ answers: schema.courseEvaluations.answers })
    .from(schema.courseEvaluations)
    .where(and(eq(schema.courseEvaluations.userId, userId), eq(schema.courseEvaluations.courseId, courseId)))
    .limit(1);
  return row ?? null;
}

/**
 * Whether someone has reached the end of a course.
 *
 * The course author's trigger for the evaluation is "completion of the final
 * required learning activity", so that is what this asks: the last lesson of
 * the last unit, marked complete. Because lessons open only once the workbook
 * before them is filled in, finishing the last one already means finishing
 * the rest; counting all of them as well would only add a second way for this
 * to disagree with itself.
 */
export async function hasFinishedCourse(userId: string, courseId: string) {
  const modules = await db
    .select({ id: schema.courseModules.id })
    .from(schema.courseModules)
    .where(eq(schema.courseModules.courseId, courseId))
    .orderBy(asc(schema.courseModules.position));
  const lessons = await db
    .select({ id: schema.lessons.id, moduleId: schema.lessons.moduleId })
    .from(schema.lessons)
    .where(and(eq(schema.lessons.courseId, courseId), eq(schema.lessons.published, true)))
    .orderBy(asc(schema.lessons.position));

  const ordered = modules.flatMap((m) => lessons.filter((l) => l.moduleId === m.id));
  const last = ordered.at(-1);
  if (!last) return false;

  const [done] = await db
    .select({ lessonId: schema.lessonProgress.lessonId })
    .from(schema.lessonProgress)
    .where(and(eq(schema.lessonProgress.userId, userId), eq(schema.lessonProgress.lessonId, last.id)))
    .limit(1);
  return Boolean(done);
}
