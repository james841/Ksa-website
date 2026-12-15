import { and, eq, lte } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db, schema } from "@/lib/db";
import { sendCampaign } from "@/lib/campaigns";
import { sendCourseNudges } from "@/lib/learning-reminders";

// 60 seconds is the limit on Vercel's free plan. On a paid plan you can raise
// this (up to 300) if a campaign ever has more recipients than one minute allows.
export const maxDuration = 60;

/**
 * Sends scheduled campaigns whose time has come, and nudges learners who have
 * gone quiet on a course. Call it every 5-15 minutes:
 *   Vercel Cron, a server crontab, or Windows Task Scheduler with
 *   curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://yoursite.com/api/cron/campaigns
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = secret.length > 8 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Unauthorised", { status: 401 });

  const due = await db
    .select({ id: schema.emailCampaigns.id })
    .from(schema.emailCampaigns)
    .where(and(eq(schema.emailCampaigns.status, "scheduled"), lte(schema.emailCampaigns.scheduledAt, new Date())));
  for (const c of due) await sendCampaign(c.id);

  /*
   * The same daily run also nudges learners who have gone quiet on a course.
   *
   * It rides along here rather than having its own entry in vercel.json
   * because Vercel's free plan is strict about how many scheduled jobs a
   * project may have, and a second one risked a deploy that would not go out
   * at all. /api/cron/reminders does the same work on its own if you would
   * rather run it separately.
   *
   * A failure here must not lose the campaigns that already went, so it is
   * caught and reported rather than thrown.
   */
  let nudges: unknown = null;
  try {
    nudges = await sendCourseNudges();
  } catch (err) {
    console.error("[cron] course nudges failed", err);
    nudges = { error: true };
  }

  return Response.json({ sent: due.length, nudges });
}
