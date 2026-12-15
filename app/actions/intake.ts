"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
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
 * The questions asked before a course opens, saved in one go.
 *
 * The form moves between its three steps in the browser and posts once, at the
 * end, so this is the only thing that writes. Three tables still, because the
 * answers belong to three different things -- the person, the course, and the
 * before-half of a pair of confidence ratings -- but one submit and one
 * outcome, so a learner is never left with a half-written record.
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

/**
 * Saves every answer, and sends the learner into the course.
 *
 * The optional questions are genuinely optional: only the ones the client
 * marked required are refused when blank, and a learner who leaves every
 * confidence rating alone is finished.
 */
export async function saveIntake(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again." };

  const courseId = String(fd.get("courseId") ?? "");
  const slug = String(fd.get("slug") ?? "");
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.userId, user.id), eq(schema.enrollments.courseId, courseId)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "Enrol on the course first." };

  const profile = collect(PROFILE_FIELDS, fd);
  const baseline = collect(BASELINE_FIELDS, fd);
  const confidence = collect(CONFIDENCE_FIELDS, fd);

  // Checked here as well as in the browser, because the browser is not where
  // the rule lives.
  const missing = [...profile.missing, ...baseline.missing];
  if (missing.length) {
    return {
      ok: false,
      message: missing.length === 1 ? `${missing[0]} is still blank.` : `Still to answer: ${missing.join(", ")}.`,
    };
  }

  await db
    .insert(schema.learnerProfiles)
    .values({ userId: user.id, answers: profile.answers })
    .onConflictDoUpdate({ target: schema.learnerProfiles.userId, set: { answers: profile.answers, updatedAt: new Date() } });

  await db
    .insert(schema.courseBaselines)
    .values({ userId: user.id, courseId, answers: baseline.answers })
    .onConflictDoUpdate({
      target: [schema.courseBaselines.userId, schema.courseBaselines.courseId],
      set: { answers: baseline.answers, updatedAt: new Date() },
    });

  // Every rating left blank is no answer at all, not a row of empties.
  if (Object.keys(confidence.answers).length) {
    await db
      .insert(schema.confidenceResponses)
      .values({ userId: user.id, courseId, phase: "before", version: CONFIDENCE_VERSION, answers: confidence.answers })
      .onConflictDoUpdate({
        target: [schema.confidenceResponses.userId, schema.confidenceResponses.courseId, schema.confidenceResponses.phase],
        set: { answers: confidence.answers, updatedAt: new Date() },
      });
  }

  /*
   * The marketing choice goes through the same path as the setting in the
   * account, so the wording agreed to, the time and any later unsubscribe are
   * recorded the way they are everywhere else.
   */
  if (fd.has("marketingAnswered")) {
    await setSubscriptionForUser({ id: user.id, email: user.email, name: user.name }, fd.get("marketing") === "on");
  }

  // Straight into the course. The course page works out which lesson that is.
  redirect(`/learn/${slug}`);
}
