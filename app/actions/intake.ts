"use server";

import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { setSubscriptionForUser } from "@/lib/subscriptions";
import {
  BASELINE_FIELDS,
  CONFIDENCE_FIELDS,
  CONFIDENCE_VERSION,
  COUNTRIES,
  type IntakeField,
  PROFILE_FIELDS,
} from "@/lib/learner-intake";
import type { ActionState } from "@/lib/validation";

/*
 * The questions asked before a course opens.
 *
 * Three small saves rather than one: the profile belongs to the person and
 * follows them to their next course, the baseline belongs to this course, and
 * the confidence ratings are optional and may never be answered at all.
 * Saving them separately means a learner who stops halfway keeps what they
 * already typed.
 *
 * Nothing here trusts the form about which questions exist. The field list in
 * lib/learner-intake.ts is the only source, so a box added to the page cannot
 * write anything the client did not ask for.
 */

/** Reads and checks one set of answers against the questions that set declares. */
function collect(fields: IntakeField[], fd: FormData) {
  const answers: Record<string, string> = {};
  const missing: string[] = [];

  for (const f of fields) {
    // A multi-answer question comes back once per box ticked.
    const raw = f.kind === "multi" ? fd.getAll(f.key).filter((v) => typeof v === "string").join("; ") : String(fd.get(f.key) ?? "");
    const value = raw.replace(/\s+/g, " ").trim().slice(0, f.maxLength ?? 120);

    if (!value) {
      if (f.required) missing.push(f.label);
      continue; // an unanswered optional question is absent, not empty
    }

    // A question with a list of answers only accepts one off that list, so a
    // tampered form cannot write a value the client never offered.
    if (f.options && !f.kind.startsWith("multi") && !f.options.includes(value)) continue;
    if (f.kind === "multi" && f.options) {
      const picked = value.split("; ").filter((v) => f.options?.includes(v));
      if (!picked.length) continue;
      answers[f.key] = picked.join("; ");
      continue;
    }
    if (f.kind === "country" && !COUNTRIES.some(([code]) => code === value)) continue;
    if (f.kind === "rating" && !(f.options ?? []).includes(value)) continue;

    answers[f.key] = value;
  }

  return { answers, missing };
}

const problem = (missing: string[]): ActionState => ({
  ok: false,
  message: missing.length === 1 ? `${missing[0]} is still blank.` : `Still blank: ${missing.join(", ")}.`,
});

/** Step one: who they are. Saved against the account, reused for later courses. */
export async function saveLearnerProfile(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again." };

  const { answers, missing } = collect(PROFILE_FIELDS, fd);
  if (missing.length) return problem(missing);

  await db
    .insert(schema.learnerProfiles)
    .values({ userId: user.id, answers })
    .onConflictDoUpdate({
      target: schema.learnerProfiles.userId,
      // Merged in the database so a later course adding a question does not
      // wipe what an earlier one already learned.
      set: { answers, updatedAt: new Date() },
    });

  return { ok: true, message: "Saved." };
}

/** Step two: where this course finds them. One per enrolment. */
export async function saveCourseBaseline(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again." };

  const courseId = String(fd.get("courseId") ?? "");
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.userId, user.id), eq(schema.enrollments.courseId, courseId)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "Enrol on the course first." };

  const { answers, missing } = collect(BASELINE_FIELDS, fd);
  if (missing.length) return problem(missing);

  await db
    .insert(schema.courseBaselines)
    .values({ userId: user.id, courseId, answers })
    .onConflictDoUpdate({
      target: [schema.courseBaselines.userId, schema.courseBaselines.courseId],
      set: { answers, updatedAt: new Date() },
    });

  return { ok: true, message: "Saved." };
}

/**
 * Step three: the optional self-ratings, and the marketing choice.
 *
 * Every question here can be left alone, so there is nothing to refuse. The
 * marketing choice is recorded whichever way it goes, with the exact wording
 * that was agreed to, because a record of consent that only stores a yes is
 * not a record of consent.
 */
export async function saveStartingConfidence(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again." };

  const courseId = String(fd.get("courseId") ?? "");
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.userId, user.id), eq(schema.enrollments.courseId, courseId)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "Enrol on the course first." };

  const { answers } = collect(CONFIDENCE_FIELDS, fd);
  if (Object.keys(answers).length) {
    await db
      .insert(schema.confidenceResponses)
      .values({ userId: user.id, courseId, phase: "before", version: CONFIDENCE_VERSION, answers })
      .onConflictDoUpdate({
        target: [schema.confidenceResponses.userId, schema.confidenceResponses.courseId, schema.confidenceResponses.phase],
        set: { answers, updatedAt: new Date() },
      });
  }

  /*
   * The marketing choice. This goes through the same path as the setting in
   * the account, so the wording agreed to, the time and the later unsubscribe
   * are all recorded the way they already are everywhere else, rather than
   * this one screen keeping its own half-record.
   */
  if (fd.has("marketingAnswered")) {
    await setSubscriptionForUser({ id: user.id, email: user.email, name: user.name }, fd.get("marketing") === "on");
  }

  return { ok: true, message: "Saved." };
}
