import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { BASELINE_FIELDS, PROFILE_FIELDS, requiredKeys } from "@/lib/learner-intake";

/**
 * What a learner has already told us, for the start-of-course questions.
 *
 * Read in one place because three parts of the site need the same answer: the
 * form that asks what is still missing, the lessons that will not open until
 * it is, and the admin report.
 */
export async function getIntake(userId: string, courseId: string) {
  const [profile, baseline, confidence] = await Promise.all([
    db.select().from(schema.learnerProfiles).where(eq(schema.learnerProfiles.userId, userId)).limit(1),
    db
      .select()
      .from(schema.courseBaselines)
      .where(and(eq(schema.courseBaselines.userId, userId), eq(schema.courseBaselines.courseId, courseId)))
      .limit(1),
    db
      .select()
      .from(schema.confidenceResponses)
      .where(
        and(
          eq(schema.confidenceResponses.userId, userId),
          eq(schema.confidenceResponses.courseId, courseId),
          eq(schema.confidenceResponses.phase, "before"),
        ),
      )
      .limit(1),
  ]);

  return {
    profile: profile[0]?.answers ?? {},
    baseline: baseline[0]?.answers ?? {},
    confidence: confidence[0]?.answers ?? {},
  };
}

export type Intake = Awaited<ReturnType<typeof getIntake>>;

/**
 * Which step still needs answering.
 *
 * Only the questions the client marked required count. The optional ones are
 * genuinely optional: a learner who leaves every rating blank is finished, and
 * the course opens.
 */
export function intakeStep(intake: Intake): "profile" | "baseline" | "confidence" | "done" {
  const answered = (keys: string[], answers: Record<string, string>) => keys.every((k) => (answers[k] ?? "").trim());
  if (!answered(requiredKeys(PROFILE_FIELDS), intake.profile)) return "profile";
  if (!answered(requiredKeys(BASELINE_FIELDS), intake.baseline)) return "baseline";
  return "done";
}

/**
 * Whether the course should open for this learner yet.
 *
 * The client's instruction is that the form comes before the course. His
 * specification also says an optional question must never block anyone, so
 * the two meet here: the questions he marked required have to be answered,
 * and the rest can be left alone.
 */
export async function intakeDone(userId: string, courseId: string) {
  return intakeStep(await getIntake(userId, courseId)) === "done";
}
