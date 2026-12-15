import { timingSafeEqual } from "node:crypto";
import { sendCourseNudges } from "@/lib/learning-reminders";

// 60 seconds is the limit on Vercel's free plan.
export const maxDuration = 60;

/**
 * Emails learners who started a course and went quiet.
 *
 * The daily campaigns job already calls this work, so on Vercel nothing needs
 * adding to vercel.json. This route exists for the two cases that one does not
 * cover: running it on a schedule of your own (cron-job.org, a server crontab)
 * and running it by hand to see what it would do:
 *
 *   curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://yoursite.com/api/cron/reminders
 *
 * Running it twice in a day costs nothing: a learner who has just been emailed
 * is outside the window and is skipped.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = secret.length > 8 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Unauthorised", { status: 401 });

  return Response.json(await sendCourseNudges());
}
