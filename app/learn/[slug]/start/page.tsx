import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseForLearner } from "@/lib/data/learning";
import { getIntake, intakeStep } from "@/lib/data/intake";
import { IntakeWizard } from "@/components/courses/intake-wizard";
import { saveIntake } from "@/app/actions/intake";
import { BASELINE_FIELDS, CONFIDENCE_FIELDS, CONFIDENCE_SCALE, MARKETING, PROFILE_FIELDS } from "@/lib/learner-intake";
import { Logo } from "@/components/layout/logo";
import { Lock } from "@/components/ui/icons";

/*
 * The questions asked once, before the course opens.
 *
 * Three steps, because they are three different things: who the learner is,
 * where this course finds them, and how confident they feel. The first is kept
 * on the account, so somebody starting their second course walks straight past
 * it. The last is entirely optional and says so.
 *
 * The page is the gate as well as the form: a learner with the required
 * answers still missing is sent back here from the lessons, so the rule lives
 * in one place rather than on every lesson page.
 *
 * There is no way out of here but through, because the client asked for the
 * form to be answered before the course opens. The logo still goes home, so
 * somebody who enrolled by mistake is not trapped on the page.
 */
export const instant = false;

export const metadata: Metadata = { title: "Before you start" };

export default async function StartCourse({ params }: PageProps<"/learn/[slug]/start">) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/learn/${slug}/start`)}`);

  const data = await getCourseForLearner(slug, user);
  if (!data) notFound();
  if (!data.enrollment) redirect(`/courses/${slug}`);

  const intake = await getIntake(user.id, data.course.id);

  // Everything required is answered: nothing to ask, so go and learn.
  if (intakeStep(intake) === "done") redirect(`/learn/${slug}`);

  const steps = [
    {
      key: "profile",
      title: "About you",
      blurb: "Asked once. Your next course will not ask again.",
      fields: PROFILE_FIELDS,
    },
    {
      key: "baseline",
      title: "Your research",
      blurb: "Where this course finds you. Nothing here is a test, and nothing is marked.",
      fields: BASELINE_FIELDS,
    },
    {
      key: "confidence",
      title: "Where you are starting",
      blurb: "All optional. You will be asked the same six at the end, which is the only way either of us can see what changed.",
      note: CONFIDENCE_SCALE,
      fields: CONFIDENCE_FIELDS,
    },
  ];

  return (
    <div className="min-h-dvh bg-mist pb-16">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-5 py-4">
          {/* Logo brings its own link home, which is the one way off this page. */}
          <Logo className="h-7 w-auto" />
          <p className="min-w-0 truncate text-sm font-semibold text-reading">{data.course.title}</p>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5">
        <div className="mt-8 mb-6">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
            <Lock size={13} /> One-off, before the course opens
          </p>
          <h1 className="mt-2 font-display text-3xl leading-tight text-reading sm:text-4xl">Before you start</h1>
          <p className="mt-2.5 max-w-prose leading-relaxed text-muted">
            Three short steps. They tell the academy who its learners are and where this course finds you, which is how it gets
            better. Your answers are yours: they are not shown to other learners and never sold.
          </p>
        </div>

        <IntakeWizard
          steps={steps}
          saved={{ ...intake.profile, ...intake.baseline, ...intake.confidence }}
          hidden={{ courseId: data.course.id, slug }}
          action={saveIntake}
          marketing={MARKETING}
        />

        <p className="mt-5 px-1 text-xs leading-relaxed text-muted">
          You can correct any of this later from your account. The academy does not ask for your age, gender, race, address or any
          identity number.
        </p>
      </main>
    </div>
  );
}
