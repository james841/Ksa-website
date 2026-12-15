import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseForLearner } from "@/lib/data/learning";
import { getIntake, intakeStep } from "@/lib/data/intake";
import { IntakeStep } from "@/components/courses/intake-form";
import { saveCourseBaseline, saveLearnerProfile, saveStartingConfidence } from "@/app/actions/intake";
import { BASELINE_FIELDS, CONFIDENCE_FIELDS, CONFIDENCE_SCALE, MARKETING, PROFILE_FIELDS } from "@/lib/learner-intake";
import { ArrowRight, Check } from "@/components/ui/icons";

/*
 * The questions asked once, before the course opens.
 *
 * Three steps, because they are three different things: who the learner is,
 * where this course finds them, and how confident they feel. The first is kept
 * on the account, so somebody starting their second course walks straight past
 * it. The last is entirely optional and says so.
 *
 * The page is the gate as well as the form: a learner with the required
 * answers still missing is sent back here from the lessons, so there is one
 * rule in one place rather than a check on every lesson page.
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
  const step = intakeStep(intake);
  const firstLesson = data.ordered.find((l) => l.published)?.id ?? data.ordered[0]?.id;

  // Everything answered: nothing to ask, so go and learn.
  if (step === "done") redirect(firstLesson ? `/learn/${slug}/${firstLesson}` : `/courses/${slug}`);

  const steps = [
    { key: "profile", title: "About you", done: step !== "profile" },
    { key: "baseline", title: "Your research", done: step === "confidence" },
    { key: "confidence", title: "Where you are starting", done: false },
  ];

  return (
    <div className="min-h-dvh bg-mist pb-16">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-5 py-4">
          <p className="min-w-0 truncate text-sm font-semibold text-reading">{data.course.title}</p>
          <Link href={`/courses/${slug}`} className="shrink-0 text-sm text-muted hover:text-blue">
            Leave
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5">
        <div className="mt-8">
          <h1 className="font-display text-3xl leading-tight text-reading">Before you start</h1>
          <p className="mt-2 max-w-prose leading-relaxed text-muted">
            A few questions, asked once. They tell the academy who its learners are and where the course finds you, which is how
            it gets better. Your answers are yours: they are not shown to other learners and never sold.
          </p>
        </div>

        {/* Where they are in the three steps. */}
        <ol className="mt-6 flex gap-2">
          {steps.map((s) => {
            const now = s.key === step;
            return (
              <li key={s.key} className="min-w-0 flex-1">
                <div className={`h-1 rounded-full ${s.done || now ? "bg-blue" : "bg-mist-200"}`} />
                <p className={`mt-1.5 truncate text-xs ${now ? "font-bold text-blue" : s.done ? "text-muted" : "text-muted/70"}`}>
                  {s.done ? <Check size={11} className="mr-1 inline" /> : null}
                  {s.title}
                </p>
              </li>
            );
          })}
        </ol>

        <section className="mt-5 rounded-3xl bg-white p-6 ring-1 ring-line sm:p-8">
          {step === "profile" ? (
            <>
              <h2 className="font-display text-xl text-reading">About you</h2>
              <p className="mt-1.5 mb-6 text-sm leading-relaxed text-muted">
                Asked once. Your next course will not ask again.
              </p>
              <IntakeStep fields={PROFILE_FIELDS} action={saveLearnerProfile} saved={intake.profile} submitLabel="Continue" />
            </>
          ) : step === "baseline" ? (
            <>
              <h2 className="font-display text-xl text-reading">Your research</h2>
              <p className="mt-1.5 mb-6 text-sm leading-relaxed text-muted">
                Where this course finds you. Nothing here is a test, and nothing is marked.
              </p>
              <IntakeStep
                fields={BASELINE_FIELDS}
                action={saveCourseBaseline}
                saved={intake.baseline}
                hidden={{ courseId: data.course.id }}
                submitLabel="Continue"
              />
            </>
          ) : (
            <>
              <h2 className="font-display text-xl text-reading">Where you are starting</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                All optional. You will be asked the same six at the end, which is the only way either of us can see what changed.
              </p>
              <p className="mt-3 mb-6 rounded-xl bg-mist px-4 py-3 text-sm leading-relaxed text-muted">{CONFIDENCE_SCALE}</p>
              <IntakeStep
                fields={CONFIDENCE_FIELDS}
                action={saveStartingConfidence}
                saved={intake.confidence}
                hidden={{ courseId: data.course.id }}
                submitLabel="Save and start learning"
              >
                {/* Separate from everything above it, and off unless ticked. */}
                <div className="rounded-xl bg-mist px-4 py-3">
                  <input type="hidden" name="marketingAnswered" value="1" />
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input type="checkbox" name="marketing" className="mt-1 accent-blue" />
                    <span className="text-sm leading-snug text-reading">
                      {MARKETING.label}
                      <span className="mt-0.5 block text-xs text-muted">{MARKETING.note}</span>
                    </span>
                  </label>
                </div>
              </IntakeStep>

              {/* The ratings are optional, so there has to be a way past them. */}
              {firstLesson ? (
                <p className="mt-5 border-t border-line pt-5">
                  <Link href={`/learn/${slug}/${firstLesson}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue hover:underline">
                    Skip this and start learning <ArrowRight size={15} />
                  </Link>
                </p>
              ) : null}
            </>
          )}
        </section>

        <p className="mt-4 px-1 text-xs leading-relaxed text-muted">
          You can correct any of this later from your account. The academy does not ask for your age, gender, race, address or any
          identity number.
        </p>
      </main>
    </div>
  );
}
