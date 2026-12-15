"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { isWorkbookKey, unansweredCount } from "@/lib/workbook/fields";
import { rateLimit } from "@/lib/rate-limit";
import { createSession, destroySession, getCurrentUser, requireUser } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { getClientInfo } from "@/lib/request";
import { setSubscriptionForUser } from "@/lib/subscriptions";
import { sendWebinarConfirmation } from "@/lib/email/templates";
import { notifyTeam } from "@/lib/notify";
import { passwordRule, type ActionState } from "@/lib/validation";
import { z } from "zod";

/* ----------------------------- Webinars ----------------------------- */

export async function registerForWebinar(slug: string): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/webinars/${slug}`)}`);

  const [w] = await db.select().from(schema.webinars).where(eq(schema.webinars.slug, slug)).limit(1);
  if (!w || w.status !== "published") return { ok: false, message: "This webinar is not open for registration." };
  if (w.startsAt.getTime() < Date.now() - 60 * 60_000) return { ok: false, message: "This webinar has already taken place." };

  if (w.capacity) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.webinarRegistrations)
      .where(eq(schema.webinarRegistrations.webinarId, w.id));
    if (n >= w.capacity) return { ok: false, message: "Sorry, this webinar is full." };
  }

  // The unique index on (webinar, user) prevents duplicate registrations.
  const inserted = await db
    .insert(schema.webinarRegistrations)
    .values({ webinarId: w.id, userId: user.id })
    .onConflictDoNothing()
    .returning({ id: schema.webinarRegistrations.id });

  if (inserted.length) {
    await sendWebinarConfirmation(user.email, user.name, w).catch((e) => console.error(e));
    await notifyTeam({
      event: "webinar_registration",
      subject: `New webinar registration: ${w.title}`,
      headline: `${user.name} registered for ${w.title}`,
      rows: [
        ["Webinar", w.title],
        ["Name", user.name],
        ["Email", user.email],
      ],
      link: `/admin/webinars/${w.id}`,
      linkLabel: "See the attendee list",
    });
    updateTag(`webinar:${slug}`);
    updateTag(`user-webinars:${user.id}`);
  }
  return { ok: true, message: inserted.length ? "You're registered. Check your email for the details." : "You're already registered for this webinar." };
}

export async function cancelWebinarRegistration(slug: string): Promise<ActionState> {
  const user = await requireUser();
  const [w] = await db.select({ id: schema.webinars.id }).from(schema.webinars).where(eq(schema.webinars.slug, slug)).limit(1);
  if (!w) return { ok: false, message: "Webinar not found." };
  await db
    .delete(schema.webinarRegistrations)
    .where(and(eq(schema.webinarRegistrations.webinarId, w.id), eq(schema.webinarRegistrations.userId, user.id)));
  updateTag(`webinar:${slug}`);
  updateTag(`user-webinars:${user.id}`);
  return { ok: true, message: "Your registration has been cancelled." };
}

/* ------------------------------ Courses ------------------------------ */

export async function enrollInCourse(slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/courses/${slug}`)}`);
  const [c] = await db.select().from(schema.courses).where(eq(schema.courses.slug, slug)).limit(1);
  if (!c || c.status !== "published") redirect(`/courses/${slug}`);
  if (c.enrollmentMode !== "open" && user.role !== "admin") redirect(`/courses/${slug}?access=invite`);
  const joined = await db
    .insert(schema.enrollments)
    .values({ courseId: c.id, userId: user.id, source: "self" })
    .onConflictDoNothing()
    .returning({ id: schema.enrollments.id });
  updateTag(`user-courses:${user.id}`);
  if (joined.length)
    await notifyTeam({
      event: "course_enrolment",
      subject: `New enrolment: ${c.title}`,
      headline: `${user.name} enrolled in ${c.title}`,
      rows: [
        ["Course", c.title],
        ["Name", user.name],
        ["Email", user.email],
      ],
      link: `/admin/courses/${c.id}`,
      linkLabel: "Open the course",
    });
  /*
   * Straight to the start-of-course questions rather than to lesson one. The
   * page sends them on to the first lesson the moment the required answers
   * are in, and past itself entirely for a learner who answered them on an
   * earlier course, so nobody meets it twice.
   */
  redirect(`/learn/${slug}/start`);
}

export async function notifyMeAboutCourse(slug: string): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/courses/${slug}`)}`);
  const [c] = await db.select({ id: schema.courses.id, title: schema.courses.title }).from(schema.courses).where(eq(schema.courses.slug, slug)).limit(1);
  if (!c) return { ok: false, message: "Course not found." };
  const asked = await db
    .insert(schema.courseInterest)
    .values({ courseId: c.id, userId: user.id })
    .onConflictDoNothing()
    .returning({ userId: schema.courseInterest.userId });
  if (asked.length)
    await notifyTeam({
      event: "course_interest",
      subject: `Someone is waiting for: ${c.title}`,
      headline: `${user.name} asked to be told when ${c.title} opens`,
      rows: [
        ["Course", c.title],
        ["Name", user.name],
        ["Email", user.email],
      ],
      link: `/admin/courses/${c.id}`,
      linkLabel: "Open the course",
    });
  return { ok: true, message: "Thanks. We will email you when this course opens." };
}

export async function setLessonComplete(lessonId: string, complete: boolean) {
  const user = await requireUser();
  const [lesson] = await db.select().from(schema.lessons).where(eq(schema.lessons.id, lessonId)).limit(1);
  if (!lesson) return { ok: false as const };
  const [enr] = await db
    .select()
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, lesson.courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enr) return { ok: false as const };

  /*
   * A lesson is not finished while its workbook is empty. The course builds
   * one portfolio across every lesson, so a lesson ticked off without its
   * entries leaves a hole in the document the learner takes away at the end.
   *
   * Checked here and not only on the button, so the rule holds however the
   * action is reached.
   */
  if (complete) {
    const of = (lesson.workbook?.fields ?? []).length;
    if (of) {
      const [saved] = await db
        .select({ fields: schema.lessonAnswers.fields })
        .from(schema.lessonAnswers)
        .where(and(eq(schema.lessonAnswers.userId, user.id), eq(schema.lessonAnswers.lessonId, lessonId)))
        .limit(1);
      // A group counts once, not once per box, or a fourteen-row audit would
      // read as fourteen things outstanding.
      const missing = unansweredCount(lesson.workbook, saved?.fields ?? {});
      if (missing) return { ok: false as const, reason: "workbook" as const, missing, of };
    }
  }

  if (complete) {
    await db.insert(schema.lessonProgress).values({ userId: user.id, lessonId, courseId: lesson.courseId }).onConflictDoNothing();
  } else {
    await db.delete(schema.lessonProgress).where(and(eq(schema.lessonProgress.userId, user.id), eq(schema.lessonProgress.lessonId, lessonId)));
  }

  // Mark the course complete when every published lesson is done.
  const [{ total, done }] = await db
    .select({
      total: sql<number>`(select count(*)::int from lessons where course_id = ${lesson.courseId} and published)`,
      done: sql<number>`(select count(*)::int from lesson_progress lp join lessons l on l.id = lp.lesson_id where lp.user_id = ${user.id} and lp.course_id = ${lesson.courseId} and l.published)`,
    })
    .from(sql`(select 1) as one`);
  await db
    .update(schema.enrollments)
    .set({ lastLessonId: lessonId, completedAt: total > 0 && done >= total ? (enr.completedAt ?? new Date()) : null })
    .where(eq(schema.enrollments.id, enr.id));
  updateTag(`user-courses:${user.id}`);
  return { ok: true as const, done, total };
}

/**
 * Remembers the lesson a learner is on, so that closing the tab and coming
 * back days later opens the same page.
 *
 * Marking a lesson complete already records this, but most people stop in the
 * middle of something rather than at the end of it. This is called once when a
 * lesson opens, which is the moment that actually matters.
 */
export async function recordLessonVisit(lessonId: string) {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const };
  const [lesson] = await db
    .select({ courseId: schema.lessons.courseId })
    .from(schema.lessons)
    .where(eq(schema.lessons.id, lessonId))
    .limit(1);
  if (!lesson) return { ok: false as const };

  await db
    .update(schema.enrollments)
    .set({ lastLessonId: lessonId, updatedAt: new Date() })
    .where(and(eq(schema.enrollments.courseId, lesson.courseId), eq(schema.enrollments.userId, user.id)));
  return { ok: true as const };
}

/* ------------------------------ Account ------------------------------ */

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  country: z.string().trim().max(120).optional(),
  institution: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
});

export async function updateProfile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, errors: { name: parsed.error.issues[0].message } };
  await db
    .update(schema.users)
    .set({ name: parsed.data.name, country: parsed.data.country || null, institution: parsed.data.institution || null, phone: parsed.data.phone || null })
    .where(eq(schema.users.id, user.id));
  return { ok: true, message: "Profile saved." };
}

export async function changePassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!rateLimit(`pwchange:${user.id}`, 5, 15 * 60_000).ok) return { ok: false, message: "Too many attempts. Please wait 15 minutes." };
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id)).limit(1);
  if (!(await verifyPassword(String(fd.get("current") ?? ""), row.passwordHash))) return { ok: false, errors: { current: "Your current password is not correct." } };
  const next = passwordRule.safeParse(String(fd.get("password") ?? ""));
  if (!next.success) return { ok: false, errors: { password: next.error.issues[0].message } };
  await db.update(schema.users).set({ passwordHash: await hashPassword(next.data) }).where(eq(schema.users.id, user.id));
  // Sign out every other device, then give this browser a fresh session.
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
  await createSession(user.id);
  return { ok: true, message: "Password changed. You have been signed out on your other devices." };
}

export async function updateEmailPreferences(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { ip } = await getClientInfo();
  await setSubscriptionForUser(user, fd.get("marketing") === "on", ip);
  return { ok: true, message: fd.get("marketing") === "on" ? "You will receive KSA emails." : "You have been unsubscribed from KSA emails." };
}

export async function signOutEverywhere() {
  const user = await requireUser();
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
  await destroySession();
  redirect("/login");
}

/**
 * Saves what a learner wrote for a lesson's practice question.
 *
 * One answer per person per lesson: saving again replaces it, so returning to
 * a lesson shows what they said last time rather than a pile of attempts. It
 * is only stored for someone actually enrolled, which also stops the endpoint
 * being a place to dump text.
 */
export async function saveLessonAnswer(_prev: ActionState | null, fd: FormData): Promise<ActionState & { answer?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again to save your answer." };

  const lessonId = String(fd.get("lessonId") ?? "");
  const answer = String(fd.get("answer") ?? "").slice(0, 8000);
  const rawChoice = String(fd.get("choice") ?? "");
  const choice = rawChoice === "" ? null : Number.parseInt(rawChoice, 10);

  const [lesson] = await db.select({ id: schema.lessons.id, courseId: schema.lessons.courseId }).from(schema.lessons).where(eq(schema.lessons.id, lessonId)).limit(1);
  if (!lesson) return { ok: false, message: "That lesson could not be found." };

  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, lesson.courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "Enrol on this course to save your answers." };

  await db
    .insert(schema.lessonAnswers)
    .values({ userId: user.id, lessonId, courseId: lesson.courseId, answer, choice: Number.isFinite(choice as number) ? choice : null })
    .onConflictDoUpdate({
      target: [schema.lessonAnswers.userId, schema.lessonAnswers.lessonId],
      set: { answer, choice: Number.isFinite(choice as number) ? choice : null, updatedAt: new Date() },
    });

  return { ok: true, message: "Saved.", answer };
}

/**
 * Writes a patch into one learner's answers for a lesson.
 *
 * Everything a learner types in a lesson lives in the same `fields` object: the
 * workbook, the written practice stages and the clinic. Each of those is saved
 * by a different action, so building the object in JavaScript and writing it
 * whole means the last save wins and erases the others. The merge is therefore
 * done by the database, with jsonb `||`, which also means nothing has to be
 * read first and two saves at the same moment cannot lose each other's work.
 *
 * `excluded.fields` is the patch from the INSERT above, so the merge reads as
 * "what is already stored, with the patch laid over it".
 */
async function mergeLessonFields(opts: {
  userId: string;
  lessonId: string;
  courseId: string;
  patch: Record<string, string>;
}) {
  await db
    .insert(schema.lessonAnswers)
    .values({ userId: opts.userId, lessonId: opts.lessonId, courseId: opts.courseId, fields: opts.patch })
    .onConflictDoUpdate({
      target: [schema.lessonAnswers.userId, schema.lessonAnswers.lessonId],
      set: {
        fields: sql`coalesce(${schema.lessonAnswers.fields}, '{}'::jsonb) || excluded.fields`,
        updatedAt: new Date(),
      },
    });
}

/**
 * Saves the learner's workbook for one lesson.
 *
 * Only keys the lesson actually defines are kept, so a tampered form cannot put
 * anything else in the record, and an empty field is stored as an empty string
 * rather than dropped, which keeps the generated document's layout stable.
 */
export async function saveLessonWorkbook(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again to save your workbook." };

  const lessonId = String(fd.get("lessonId") ?? "");
  const [lesson] = await db
    .select({ id: schema.lessons.id, courseId: schema.lessons.courseId, workbook: schema.lessons.workbook })
    .from(schema.lessons)
    .where(eq(schema.lessons.id, lessonId))
    .limit(1);
  if (!lesson) return { ok: false, message: "That lesson could not be found." };

  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, lesson.courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "Enrol on this course to save your workbook." };

  /*
   * Only the boxes this tab actually changed, which the form lists. A page
   * left open in another tab holds whatever was on screen when it loaded,
   * usually nothing; writing all of its boxes would blank out work done since.
   *
   * A missing "changed" field means a form that could not tell us, so every
   * box is written, as before. An empty one means a tab that changed nothing,
   * and nothing is written.
   */
  const changed = fd.get("changed");
  const only = changed === null ? null : new Set(String(changed).split(",").filter(Boolean));

  /*
   * The boxes come back as wb_<key>, where the key is the field's own for a
   * plain box and field.entry.box inside a group. How many entries a group
   * holds is up to the learner, so the posted keys are checked against the
   * shape the lesson declares rather than against a list made in advance.
   */
  const patch: Record<string, string> = {};
  for (const [name, value] of fd.entries()) {
    if (typeof value !== "string" || !name.startsWith("wb_")) continue;
    const key = name.slice(3);
    if (only && !only.has(key)) continue;
    if (!isWorkbookKey(lesson.workbook, key)) continue;
    patch[key] = value.slice(0, 8000);
  }

  if (Object.keys(patch).length) {
    await mergeLessonFields({ userId: user.id, lessonId, courseId: lesson.courseId, patch });
    await recordWorkbookRevision({ userId: user.id, lessonId, courseId: lesson.courseId, patch });
  }

  return { ok: true, message: "Saved." };
}

/**
 * Keeps the save itself, not just its result.
 *
 * The workbook record holds what a learner's answers are now. This holds what
 * they were: one row per save, with only the boxes that save changed. A
 * learner who writes over an answer and wants the earlier one back can have
 * it, and nothing anyone writes is ever actually gone.
 *
 * It is written after the record itself and never in its place, so a failure
 * here costs the history, not the work.
 */
async function recordWorkbookRevision(opts: {
  userId: string;
  lessonId: string;
  courseId: string;
  patch: Record<string, string>;
}) {
  try {
    await db.insert(schema.workbookRevisions).values({
      userId: opts.userId,
      lessonId: opts.lessonId,
      courseId: opts.courseId,
      values: opts.patch,
    });
  } catch {
    // History is worth having, not worth failing a save over.
  }
}

/**
 * Saves one clinic case: the learner's attempt, which route they took to the
 * analysis, and what they would carry to their own topic.
 *
 * Nothing is scored. The author is explicit that a recovered title is one
 * possible refinement, so the record is of engagement, not correctness.
 */
export async function saveClinicCase(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please log in again to save your work." };

  const lessonId = String(fd.get("lessonId") ?? "");
  const caseId = String(fd.get("caseId") ?? "");
  const [lesson] = await db
    .select({ id: schema.lessons.id, courseId: schema.lessons.courseId, clinic: schema.lessons.clinic })
    .from(schema.lessons)
    .where(eq(schema.lessons.id, lessonId))
    .limit(1);
  if (!lesson) return { ok: false, message: "That lesson could not be found." };

  // Only a case this lesson actually defines, so a tampered form cannot write
  // arbitrary keys into the record.
  const known = lesson.clinic?.cases.some((c) => c.id === caseId);
  if (!known) return { ok: false, message: "That case could not be found." };

  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, lesson.courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enrolled) return { ok: false, message: "Enrol on this course to save your work." };

  const mode = String(fd.get("mode") ?? "attempt") === "worked_example" ? "worked_example" : "attempt";
  const patch: Record<string, string> = { [`clinic.${caseId}.mode`]: mode };
  /*
   * The attempt fields and the reflections the clinic itself declares, taken
   * from the lesson rather than written out here, so changing the clinic's
   * questions can never silently stop the answers being saved. Anything not
   * declared is ignored, so a tampered form cannot write into the record.
   */
  const allowed = [
    ...(lesson.clinic?.attemptFields ?? []).map((f) => f.key),
    ...(lesson.clinic?.reflectionFields ?? []).map((f) => f.key),
  ];
  for (const f of allowed) {
    const v = fd.get(f);
    if (v !== null) patch[`clinic.${caseId}.${f}`] = String(v).slice(0, 4000);
  }

  // Which route through the clinic they are working, so coming back does not
  // drop them into somebody else's cases. Only a route this clinic defines.
  const route = String(fd.get("route") ?? "");
  if (lesson.clinic?.routes.some((r) => r.code === route)) patch["clinic.route"] = route;

  await mergeLessonFields({ userId: user.id, lessonId, courseId: lesson.courseId, patch });

  return { ok: true, message: "Saved." };
}

/**
 * Records one stage of a staged practice activity as the learner checks it.
 *
 * Called directly rather than through a form, because the activity has its own
 * buttons and the learner should never wait on a save to see their feedback.
 * A failure here is silent on purpose: losing a saved stage is a smaller harm
 * than an error message over the explanation they are reading.
 */
export async function saveActivityProgress({
  lessonId,
  step,
  chosen,
  written,
}: {
  lessonId: string;
  step: number;
  chosen: number[];
  /** What the learner typed, for a stage answered in writing. */
  written?: Record<string, string>;
}) {
  const user = await getCurrentUser();
  if (!user) return { ok: false };

  const [lesson] = await db
    .select({ id: schema.lessons.id, courseId: schema.lessons.courseId, practice: schema.lessons.practice })
    .from(schema.lessons)
    .where(eq(schema.lessons.id, lessonId))
    .limit(1);
  const stages = lesson?.practice?.activity?.stages?.length ?? 0;
  // Only a stage this lesson actually has, and only real option numbers.
  if (!lesson || step < 0 || step >= stages) return { ok: false };
  const stage = lesson.practice?.activity?.stages[step];
  const options = stage?.options?.length ?? 0;
  const picks = [...new Set(chosen)].filter((n) => Number.isInteger(n) && n >= 0 && n < options).slice(0, options);

  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, lesson.courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enrolled) return { ok: false };

  const patch: Record<string, string> = { [`activity.${step}`]: JSON.stringify(picks) };
  // Only the keys this stage actually declares, so nothing else can be written
  // into the learner's answers through this action.
  for (const f of stage?.write ?? []) {
    patch[`activity.${step}.${f.key}`] = (written?.[f.key] ?? "").slice(0, 4000);
  }

  await mergeLessonFields({ userId: user.id, lessonId, courseId: lesson.courseId, patch });

  return { ok: true };
}
