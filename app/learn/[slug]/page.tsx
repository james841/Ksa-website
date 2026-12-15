import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseForLearner } from "@/lib/data/learning";
import { intakeDone } from "@/lib/data/intake";

/*
 * Private page: it is rendered fresh for each signed-in person (the server checks the
 * session and role), so there is no public page for Next.js to prepare in advance.
 * This line tells Next.js that, instead of it warning about "uncached data".
 */
export const instant = false;

export default function LearnIndex({ params }: PageProps<"/learn/[slug]">) {
  return (
    <Suspense fallback={<p className="p-10 text-muted">Opening your course…</p>}>
      <Go params={params} />
    </Suspense>
  );
}

async function Go({ params }: Pick<PageProps<"/learn/[slug]">, "params">) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/learn/${slug}`);
  const data = await getCourseForLearner(slug, user);
  if (!data || !data.hasAccess) redirect(`/courses/${slug}`);
  /*
   * The start-of-course questions come first. Sending them here rather than
   * into a lesson means a learner who enrols and lands straight on the course
   * meets the form at the natural moment, not as an interruption later.
   */
  if (data.enrollment && !(await intakeDone(user.id, data.course.id))) redirect(`/learn/${slug}/start`);
  /*
   * Back to exactly where they stopped. The lesson page records that on every
   * visit, so this is the page they were last reading, not the last one they
   * ticked off. If the workbook gate has since closed over it, fall back to
   * the furthest lesson they can actually open.
   */
  const last = data.enrollment?.lastLessonId;
  const resume = last && !data.locked.has(last) && data.ordered.some((l) => l.id === last) ? last : null;
  const target = resume ?? data.ordered.find((l) => !data.completed.has(l.id) && !data.locked.has(l.id))?.id ?? data.ordered[0]?.id;
  redirect(target ? `/learn/${slug}/${target}` : `/courses/${slug}`);
  return null;
}
