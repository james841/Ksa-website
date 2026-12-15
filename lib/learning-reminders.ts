import "server-only";
import { and, asc, count, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { sendCourseNudge } from "@/lib/email/templates";
import { moduleLabel } from "@/lib/utils";

/*
 * Nudging learners who went quiet.
 *
 * A learner who stops halfway through a course rarely decides to stop; they
 * get busy and the course falls off the end of the week. One email naming the
 * lesson they stopped on brings a fair number of them back, and it costs them
 * nothing to ignore.
 *
 * The line between a reminder and a nuisance is drawn by three rules, all of
 * them enforced below rather than left to whoever runs the job:
 *
 *   1. There is a hard cap on how many a learner can ever get for one course.
 *   2. A gap is required between one and the next, so a slow month is not
 *      several emails.
 *   3. Anything a learner does on the course resets the clock, because the
 *      enrolment's updated_at moves every time they open a lesson.
 *
 * It is deliberately not tied to the marketing list. This is about a course
 * they signed up for, so it is not a newsletter, but for exactly that reason
 * it must stay rare and must never carry an offer.
 */

/** Days of silence before the first nudge. */
const QUIET_DAYS = Number.parseInt(process.env.COURSE_NUDGE_AFTER_DAYS?.trim() ?? "", 10) || 7;
/** The most any learner will ever get for one course. */
const MAX_NUDGES = Number.parseInt(process.env.COURSE_NUDGE_MAX?.trim() ?? "", 10) || 2;

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

export async function sendCourseNudges({ limit = 200 }: { limit?: number } = {}) {
  const cutoff = daysAgo(QUIET_DAYS);

  /*
   * Everyone who has gone quiet and is still within the cap. The same cutoff
   * is used for "quiet since" and "not nudged since", so the gap between two
   * nudges is never shorter than the silence that earns one.
   */
  const candidates = await db
    .select({
      enrollmentId: schema.enrollments.id,
      userId: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      courseId: schema.courses.id,
      courseTitle: schema.courses.title,
      slug: schema.courses.slug,
      lastLessonId: schema.enrollments.lastLessonId,
      quietSince: schema.enrollments.updatedAt,
      sent: schema.enrollments.reminderCount,
    })
    .from(schema.enrollments)
    .innerJoin(schema.users, eq(schema.users.id, schema.enrollments.userId))
    .innerJoin(schema.courses, eq(schema.courses.id, schema.enrollments.courseId))
    .where(
      and(
        isNull(schema.enrollments.completedAt),
        lt(schema.enrollments.updatedAt, cutoff),
        lt(schema.enrollments.reminderCount, MAX_NUDGES),
        or(isNull(schema.enrollments.remindedAt), lt(schema.enrollments.remindedAt, cutoff)),
        // A course that is no longer open is not something to call anyone back to.
        eq(schema.courses.status, "published"),
        // Suspended accounts are not emailed.
        eq(schema.users.status, "active"),
      ),
    )
    .orderBy(asc(schema.enrollments.updatedAt))
    .limit(limit);

  let sent = 0;
  const failed: string[] = [];

  for (const c of candidates) {
    try {
      const [[progress], [total], lesson] = await Promise.all([
        db
          .select({ n: count() })
          .from(schema.lessonProgress)
          .where(and(eq(schema.lessonProgress.userId, c.userId), eq(schema.lessonProgress.courseId, c.courseId))),
        db
          .select({ n: count() })
          .from(schema.lessons)
          .where(and(eq(schema.lessons.courseId, c.courseId), eq(schema.lessons.published, true))),
        whereTheyStopped(c.lastLessonId),
      ]);

      await sendCourseNudge(c.email, c.name, {
        courseTitle: c.courseTitle,
        slug: c.slug,
        nextLesson: lesson,
        done: progress?.n ?? 0,
        total: total?.n ?? 0,
        quietDays: Math.max(1, Math.round((Date.now() - c.quietSince.getTime()) / 86_400_000)),
      });

      /*
       * Marked as sent without touching updated_at, which is the learner's own
       * activity and must not be moved by us: setting it here would make the
       * learner look active and push their next nudge away for no reason.
       */
      await db
        .update(schema.enrollments)
        .set({ remindedAt: new Date(), reminderCount: sql`${schema.enrollments.reminderCount} + 1` })
        .where(eq(schema.enrollments.id, c.enrollmentId));
      sent++;
    } catch (err) {
      // One bad address must not stop the rest of the run.
      failed.push(c.email);
      console.error("[nudge] failed for", c.email, err);
    }
  }

  return { considered: candidates.length, sent, failed: failed.length };
}

/** The unit and lesson a learner stopped on, in the words the course uses. */
async function whereTheyStopped(lessonId: string | null) {
  if (!lessonId) return null;
  const [row] = await db
    .select({
      title: schema.lessons.title,
      code: schema.lessons.code,
      unit: schema.courseModules.title,
      position: schema.courseModules.position,
    })
    .from(schema.lessons)
    .innerJoin(schema.courseModules, eq(schema.courseModules.id, schema.lessons.moduleId))
    .where(eq(schema.lessons.id, lessonId))
    .limit(1);
  if (!row) return null;
  const unit = moduleLabel(row.unit, row.position);
  return `${unit ? `${unit.label} · ` : ""}${row.title}`;
}
