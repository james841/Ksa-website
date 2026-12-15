import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { can, type Section } from "@/lib/auth/permissions";
import { QUESTIONS } from "@/lib/course-evaluation";
import { BASELINE_FIELDS, CONFIDENCE_FIELDS, COUNTRIES, PROFILE_FIELDS } from "@/lib/learner-intake";

// Which admin section each export belongs to.
const exportSection: Record<string, Section> = { quotes: "quotes", users: "users", subscribers: "subscribers", attendees: "webinars", learners: "courses", evaluations: "courses", intake: "courses" };

const csvCell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
  // Prevent spreadsheet formula injection.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (rows: Record<string, unknown>[]) =>
  rows.length ? [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map(csvCell).join(","))].join("\n") : "";

export async function GET(req: Request, ctx: RouteContext<"/api/admin/export/[type]">) {
  const user = await getCurrentUser();
  const { type } = await ctx.params;
  if (!user || user.role !== "admin" || !can(user.staffRole, exportSection[type] ?? "team")) return new Response("Forbidden", { status: 403 });
  const url = new URL(req.url);
  let rows: Record<string, unknown>[] = [];

  if (type === "quotes") {
    rows = await db
      .select({ reference: schema.quoteRequests.reference, created: schema.quoteRequests.createdAt, status: schema.quoteRequests.status, name: schema.quoteRequests.name, email: schema.quoteRequests.email, phone: schema.quoteRequests.phone, country: schema.quoteRequests.country, service: schema.quoteRequests.service, promoCode: schema.quoteRequests.promoCode, description: schema.quoteRequests.description })
      .from(schema.quoteRequests)
      .orderBy(desc(schema.quoteRequests.createdAt));
  } else if (type === "users") {
    rows = await db
      .select({ name: schema.users.name, email: schema.users.email, role: schema.users.role, status: schema.users.status, country: schema.users.country, institution: schema.users.institution, verified: schema.users.emailVerifiedAt, registered: schema.users.createdAt })
      .from(schema.users)
      .orderBy(desc(schema.users.createdAt));
  } else if (type === "subscribers") {
    rows = await db
      .select({ email: schema.emailSubscriptions.email, name: schema.emailSubscriptions.name, status: schema.emailSubscriptions.status, source: schema.emailSubscriptions.source, consentedAt: schema.emailSubscriptions.consentedAt, unsubscribedAt: schema.emailSubscriptions.unsubscribedAt })
      .from(schema.emailSubscriptions)
      .orderBy(desc(schema.emailSubscriptions.createdAt));
  } else if (type === "attendees") {
    const webinarId = url.searchParams.get("webinar") ?? "";
    rows = await db
      .select({ name: schema.users.name, email: schema.users.email, country: schema.users.country, institution: schema.users.institution, registered: schema.webinarRegistrations.createdAt, attended: schema.webinarRegistrations.attended })
      .from(schema.webinarRegistrations)
      .innerJoin(schema.users, eq(schema.users.id, schema.webinarRegistrations.userId))
      .where(eq(schema.webinarRegistrations.webinarId, webinarId));
  } else if (type === "evaluations") {
    /*
     * Course feedback, one row per learner, one column per question.
     *
     * No name and no email: the author's specification asks for pseudonymous
     * reporting, and a spreadsheet of who said what about a course would be
     * passed around far more easily than it should be.
     */
    const courseId = url.searchParams.get("course") ?? "";
    const found = await db
      .select({ answers: schema.courseEvaluations.answers, version: schema.courseEvaluations.version, submitted: schema.courseEvaluations.updatedAt })
      .from(schema.courseEvaluations)
      .where(eq(schema.courseEvaluations.courseId, courseId))
      .orderBy(desc(schema.courseEvaluations.updatedAt));
    rows = found.map((r, i) => ({
      response: i + 1,
      submitted: r.submitted,
      questionnaire_version: r.version,
      ...Object.fromEntries(QUESTIONS.map((q) => [q.id, r.answers[q.id] ?? ""])),
    }));
  } else if (type === "intake") {
    /*
     * What learners said before starting a course: their details, where their
     * research stands, and their starting confidence, one row each.
     *
     * The name and email ARE here, unlike the feedback export. These answers
     * are not anonymous by design: the academy asks who its learners are so it
     * can plan around them, and the person who gave an answer is part of the
     * answer. It sits behind the courses permission like everything else.
     */
    const courseId = url.searchParams.get("course") ?? "";
    const found = await db
      .select({
        name: schema.users.name,
        email: schema.users.email,
        enrolled: schema.enrollments.createdAt,
        profile: schema.learnerProfiles.answers,
        baseline: schema.courseBaselines.answers,
        confidence: schema.confidenceResponses.answers,
      })
      .from(schema.enrollments)
      .innerJoin(schema.users, eq(schema.users.id, schema.enrollments.userId))
      .leftJoin(schema.learnerProfiles, eq(schema.learnerProfiles.userId, schema.enrollments.userId))
      .leftJoin(
        schema.courseBaselines,
        and(eq(schema.courseBaselines.userId, schema.enrollments.userId), eq(schema.courseBaselines.courseId, courseId)),
      )
      .leftJoin(
        schema.confidenceResponses,
        and(
          eq(schema.confidenceResponses.userId, schema.enrollments.userId),
          eq(schema.confidenceResponses.courseId, courseId),
          eq(schema.confidenceResponses.phase, "before"),
        ),
      )
      .where(eq(schema.enrollments.courseId, courseId))
      .orderBy(desc(schema.enrollments.createdAt));

    const countryName = new Map(COUNTRIES);
    rows = found.map((r) => ({
      name: r.name,
      email: r.email,
      enrolled: r.enrolled,
      ...Object.fromEntries(
        PROFILE_FIELDS.map((f) => {
          const v = r.profile?.[f.key] ?? "";
          // The country is stored as its code; a spreadsheet wants the name.
          return [f.key, f.kind === "country" && v ? (countryName.get(v) ?? v) : v];
        }),
      ),
      ...Object.fromEntries(BASELINE_FIELDS.map((f) => [f.key, r.baseline?.[f.key] ?? ""])),
      ...Object.fromEntries(CONFIDENCE_FIELDS.map((f) => [f.key, r.confidence?.[f.key] ?? ""])),
    }));
  } else {
    return new Response("Unknown export", { status: 404 });
  }

  await audit(user.id, "export", type);
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ksa-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
