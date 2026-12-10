"use server";

import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { cleanAnswers, VERSION } from "@/lib/course-evaluation";

type State = { ok: boolean; message?: string } | null;

/**
 * Saves a learner's evaluation of a course they have finished.
 *
 * Everything that decides whether this is allowed is read from the database,
 * never from the form: the page could say the course is complete and be wrong,
 * or be made to say it. Answering is voluntary, one answer is enough, and
 * sending it again replaces the previous one rather than adding a second.
 */
export async function saveCourseEvaluation(_prev: State, fd: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again to send your feedback." };

  const courseId = String(fd.get("courseId") ?? "");
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "This course is not on your account." };

  // Finished means every published lesson, counted here rather than trusted.
  const lessons = await db
    .select({ id: schema.lessons.id })
    .from(schema.lessons)
    .where(and(eq(schema.lessons.courseId, courseId), eq(schema.lessons.published, true)));
  const done = lessons.length
    ? await db
        .select({ lessonId: schema.lessonProgress.lessonId })
        .from(schema.lessonProgress)
        .where(
          and(
            eq(schema.lessonProgress.userId, user.id),
            inArray(
              schema.lessonProgress.lessonId,
              lessons.map((l) => l.id),
            ),
          ),
        )
    : [];
  if (!lessons.length || done.length < lessons.length) {
    return { ok: false, message: "The evaluation opens once you have finished every lesson." };
  }

  const answers = cleanAnswers(fd.entries());
  if (!Object.keys(answers).length) {
    return { ok: false, message: "Answer at least one question, or close this for now." };
  }

  await db
    .insert(schema.courseEvaluations)
    .values({ userId: user.id, courseId, answers, version: VERSION })
    .onConflictDoUpdate({
      target: [schema.courseEvaluations.userId, schema.courseEvaluations.courseId],
      set: { answers, version: VERSION, updatedAt: new Date() },
    });

  return { ok: true };
}
