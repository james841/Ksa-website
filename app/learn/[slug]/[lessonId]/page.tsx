import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, IDLE_MINUTES } from "@/lib/auth/session";
import { IdleGuard } from "@/components/auth/idle-guard";
import { getCourseEvaluation, getCourseForLearner, getLessonContent } from "@/lib/data/learning";
import { markdownToHtml } from "@/lib/email";
import { toEmbedUrl, moduleLabel } from "@/lib/utils";
import { unansweredCount } from "@/lib/workbook/fields";
import { intakeDone } from "@/lib/data/intake";
import { Logo } from "@/components/layout/logo";
import { LessonCompleteButton } from "@/components/courses/lesson-complete";
import { UnitRecap } from "@/components/courses/unit-recap";
import { LessonVideo } from "@/components/courses/lesson-video";
import { PracticeBox } from "@/components/courses/practice-box";
import { CourseContents } from "@/components/courses/course-contents";
import { ReadingProgress } from "@/components/courses/reading-progress";
import { ResumePoint } from "@/components/courses/resume-point";
import { WorkbookForm } from "@/components/courses/workbook-form";
import { ClinicBox } from "@/components/courses/clinic-box";
import { CourseEvaluation } from "@/components/courses/course-evaluation";
import { DataSaverToggle } from "@/components/ui/data-saver-toggle";
import { ArrowLeft, ArrowRight, Check, Download, File, Lock, X } from "@/components/ui/icons";

const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/*
 * Private page: it is rendered fresh for each signed-in person (the server checks the
 * session and role), so there is no public page for Next.js to prepare in advance.
 * This line tells Next.js that, instead of it warning about "uncached data".
 */
export const instant = false;

export default function LessonPage({ params, searchParams }: PageProps<"/learn/[slug]/[lessonId]">) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Loading lesson…</div>}>
      <Lesson params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Lesson({ params, searchParams }: Pick<PageProps<"/learn/[slug]/[lessonId]">, "params" | "searchParams">) {
  const { slug, lessonId } = await params;
  const sentBack = (await searchParams)?.finish === "1";
  const user = await getCurrentUser();
  const data = await getCourseForLearner(slug, user);
  if (!data) notFound();
  const meta = data.ordered.find((l) => l.id === lessonId);
  if (!meta) notFound();

  // Server-side access check: enrolled learners and admins see everything; others only preview lessons.
  if (!data.hasAccess && !meta.isPreview) {
    redirect(user ? `/courses/${slug}` : `/login?next=${encodeURIComponent(`/learn/${slug}/${lessonId}`)}`);
  }

  /*
   * The workbook gate, enforced here rather than only on the buttons. A
   * learner sent back lands on the lesson they still owe, with a note saying
   * so, instead of on an error.
   */
  if (data.locked.has(lessonId)) {
    const owed = data.ordered.find((l) => !data.workbookDone.has(l.id));
    redirect(owed ? `/learn/${slug}/${owed.id}?finish=1` : `/learn/${slug}`);
  }

  const content = await getLessonContent(lessonId, user?.id);
  if (!content) notFound();
  const { lesson, resources, answer } = content;
  const idx = data.ordered.findIndex((l) => l.id === lessonId);
  const prev = data.ordered[idx - 1];
  const next = data.ordered[idx + 1];
  const canOpen = (l: { isPreview: boolean }) => data.hasAccess || l.isPreview;
  const embed = toEmbedUrl(lesson.videoUrl);
  const total = data.ordered.length;
  const done = data.ordered.filter((l) => data.completed.has(l.id)).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  // Audio files play right on the page; everything else is listed as a download.
  const audio = data.hasAccess ? resources.filter((r) => r.mime.startsWith("audio/")) : [];
  const files = resources.filter((r) => !r.mime.startsWith("audio/"));
  const words = lesson.body ? lesson.body.split(/\s+/).length : 0;
  // The unit this lesson sits in, shown above the title so a learner always
  // knows where they are without opening the contents.
  const unitIndex = data.modules.findIndex((m) => m.lessons.some((l) => l.id === lessonId));
  const unitLabel = unitIndex >= 0 ? moduleLabel(data.modules[unitIndex].title, unitIndex) : null;
  /*
   * The portfolio is read in the last unit, once it is worth reading. Before
   * then there is no link to it from a lesson.
   */
  const inFinalUnit = unitIndex >= 0 && unitIndex === data.modules.length - 1;

  /*
   * The unit recap, shown at the foot of the unit's last lesson. It is the
   * closing beat of the unit, so it only belongs on the lesson that closes it.
   */
  const unit = unitIndex >= 0 ? data.modules[unitIndex] : null;
  const unitLessons = unit?.lessons ?? [];
  const lastOfUnit = unitLessons.at(-1)?.id === lessonId;
  const recapEmbed = toEmbedUrl(unit?.recapVideoUrl);
  const showRecap = lastOfUnit && (recapEmbed || unit?.recapNote);
  const unitDone = unitLessons.length > 0 && unitLessons.every((l) => data.completed.has(l.id));

  /*
   * The evaluation belongs at the very end: the last lesson of the course,
   * once every lesson is behind them. Asking what someone thought of a course
   * they are halfway through is asking the wrong question.
   */
  const lastLesson = data.ordered.at(-1)?.id === lessonId;
  const finished = lastLesson && data.completed.has(lessonId);
  const evaluation = user && finished && lastLesson ? await getCourseEvaluation(user.id, data.course.id) : null;
  /*
   * The course does not open until the start-of-course questions are answered.
   * Checked on the page rather than only on the link into it, so there is no
   * way round it by typing a lesson address.
   *
   * A free preview is left alone: somebody deciding whether to enrol has not
   * agreed to answer anything yet.
   */
  if (data.enrollment && !(await intakeDone(user!.id, data.course.id))) {
    redirect(`/learn/${slug}/start`);
  }

  // How much of this lesson's workbook is still empty, for the Next button.
  const workbookLeft = unansweredCount(lesson.workbook, answer?.fields ?? {});

  return (
    <div className="flex min-h-dvh flex-col">
      {/* The course player is where a learner actually sits, so the idle warning
          belongs here too. Without it they could leave a lesson open on a shared
          computer and walk away with the course still on screen. */}
      <IdleGuard minutes={IDLE_MINUTES} />
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <Logo className="hidden h-7 w-auto sm:block" />
          <span className="hidden h-6 w-px bg-line sm:block" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[0.95rem] leading-tight text-reading">{data.course.title.split(":")[0]}</p>
            <p className="truncate text-xs text-muted">
              Lesson {idx + 1} of {total}
              {data.hasAccess ? ` · ${pct}% complete` : ""}
            </p>
          </div>
          {data.hasAccess ? (
            <div
              className="hidden h-1.5 w-36 overflow-hidden rounded-full bg-mist-200 md:block"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Course progress"
            >
              <div className="h-full rounded-full bg-blue" style={{ width: `${pct}%` }} />
            </div>
          ) : null}
          <DataSaverToggle tone="light" className="hidden sm:inline-flex" />
          <Link href={user ? "/dashboard/courses" : `/courses/${slug}`} className="grid size-10 place-items-center rounded-full hover:bg-mist" aria-label="Close the course player">
            <X size={20} />
          </Link>
        </div>
        <ReadingProgress />
        {data.hasAccess ? <ResumePoint lessonId={lesson.id} /> : null}
      </header>

      <div className="grid flex-1 lg:grid-cols-[320px_1fr]">
        <CourseContents
          slug={slug}
          lessonId={lessonId}
          units={data.modules.map((mod, i) => ({
            id: mod.id,
            label: moduleLabel(mod.title, i).label,
            title: moduleLabel(mod.title, i).title,
            lessons: mod.lessons.map((l) => ({
              id: l.id,
              title: l.title,
              open: canOpen(l) && !data.locked.has(l.id),
              done: data.completed.has(l.id),
              locked: data.locked.has(l.id),
            })),
            /*
             * The recap is reached through the lesson it sits under, so it is
             * listed only when that lesson is open to this learner and the
             * unit actually has a recap to play.
             */
            recap: (() => {
              const last = mod.lessons.at(-1);
              if (!last || (!mod.recapVideoUrl && !mod.recapNote)) return null;
              return { lessonId: last.id, open: canOpen(last) && !data.locked.has(last.id) };
            })(),
          }))}
        />

        <main id="main" className="bg-mist pb-24 lg:pb-12">
          <article className="mx-auto max-w-[46rem] px-4 py-8 sm:px-8 sm:py-12">
            {!data.hasAccess ? (
              <p className="mb-6 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue">
                You are watching a free preview. <Link href={`/courses/${slug}`} className="font-semibold underline">Enrol</Link> to unlock every lesson.
              </p>
            ) : null}
            {sentBack ? (
              <p className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[#fff6e6] px-4 py-3 text-sm text-[#6d4b0b]">
                <Lock size={15} />
                <span>
                  Finish this lesson&rsquo;s workbook before moving on.{" "}
                  <a href="#workbook-title" className="font-semibold underline">
                    Go to the workbook
                  </a>
                </span>
              </p>
            ) : null}
            <div className="rounded-3xl bg-white p-6 ring-1 ring-line sm:p-10">
              <p className="text-sm font-semibold text-blue">
                {unitLabel ? `${unitLabel.label} · ${unitLabel.title}` : `Lesson ${idx + 1} of ${total}`}
              </p>
              <h1 className="mt-2.5 font-display text-[clamp(1.75rem,3.4vw,2.4rem)] leading-[1.15] tracking-tight text-reading">{lesson.title}</h1>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {lesson.code ? <span className="rounded-full bg-mist px-2.5 py-1 font-mono text-xs font-semibold text-muted">{lesson.code}</span> : null}
                <span className="rounded-full bg-mist px-2.5 py-1 text-xs font-semibold text-muted">Lesson {idx + 1} of {total}</span>
              </div>

              {/* What you should be able to do afterwards, before anything else. */}
              {lesson.outcome ? (
                <div className="mt-7 rounded-2xl border border-blue/25 bg-blue-50/60 p-5">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
                    <Check size={15} /> By the end of this lesson
                  </p>
                  <p className="mt-2 leading-relaxed text-reading">{lesson.outcome}</p>
                </div>
              ) : null}

              {lesson.body ? <div className="prose-ksa prose-lesson mt-9" dangerouslySetInnerHTML={{ __html: markdownToHtml(lesson.body) }} /> : null}
            </div>

            {audio.length ? (
              <div className="mt-5 space-y-3 rounded-3xl bg-white p-6 ring-1 ring-line sm:p-8">
                <p className="font-semibold text-ink">Listen to this lesson</p>
                <p className="-mt-2 text-sm text-muted">Audio uses far less data than video. It only starts downloading when you press play.</p>
                {audio.map((a) => (
                  <div key={a.id}>
                    <p className="mb-1.5 text-sm text-ink">
                      {a.label} <span className="text-muted">· {fileSize(a.size)}</span>
                    </p>
                    <audio controls preload="none" src={`/api/files/${a.id}`} className="w-full">
                      <a href={`/api/files/${a.id}?download=1`}>Download the audio</a>
                    </audio>
                    {a.allowDownload ? (
                      <a href={`/api/files/${a.id}?download=1`} className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue">
                        <Download size={14} /> Download to listen offline
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            {/* The video sits between the reading and the question: read the
                idea, see it done, then try it.

                The written description no longer runs above the player. The
                client asked for the panel to be the video and nothing else, so
                the note is kept for the case it was really written for: a
                lesson with no video, where it IS the lesson. */}
            {embed || lesson.videoNote ? (
              <div className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
                <h2 className="border-b border-line px-6 py-4 font-display text-lg text-reading sm:px-8">
                  {embed ? "Learning video" : "The lesson, in words"}
                </h2>
                {embed ? (
                  <div className="aspect-video bg-coal">
                    <LessonVideo key={lesson.id} embed={embed} title={lesson.title} hasLightOption={audio.length > 0 || words > 80} />
                  </div>
                ) : (
                  <div className="p-6 sm:p-8">
                    <p className="leading-relaxed text-reading">{lesson.videoNote}</p>
                  </div>
                )}
              </div>
            ) : null}

            {/* Attempt it, then apply it, then check yourself. The same three
                steps close every lesson, so the rhythm is learnable. */}
            {/* A lesson with a clinic has no separate question box: the clinic
                is its pause-and-practise, and showing both put two of them on
                the page, in two different designs. */}
            {lesson.practice?.question && !lesson.clinic?.cases?.length ? (
              <PracticeBox
                lessonId={lesson.id}
                practice={lesson.practice}
                saved={answer?.answer ?? ""}
                savedChoice={answer?.choice ?? null} fields={answer?.fields ?? {}}
                canSave={Boolean(data.enrollment)}
              />
            ) : null}

            {/* The clinic comes before the workbook: the cases are what the
                workbook's record field is a record of. */}
            {lesson.clinic?.cases?.length ? (
              <ClinicBox lessonId={lesson.id} clinic={lesson.clinic} saved={answer?.fields ?? {}} canSave={Boolean(data.enrollment)} />
            ) : null}

            {/* What they thought of the course, asked only at the end of it. */}
            {finished && lastLesson ? (
              <CourseEvaluation courseId={data.course.id} answered={Boolean(evaluation)} saved={evaluation?.answers ?? {}} />
            ) : null}

            {/* Their own workbook for this lesson, which becomes the Word
                document they download at the end. */}
            {lesson.workbook?.fields?.length ? (
              <WorkbookForm
                lessonId={lesson.id}
                workbook={lesson.workbook}
                saved={answer?.fields ?? {}}
                canSave={Boolean(data.enrollment)}
                portfolioHref={inFinalUnit ? `/learn/${slug}/workbook` : null}
              />
            ) : null}

            {lesson.review ? (
              <section aria-labelledby="review-title" className="mt-5 rounded-3xl bg-white p-6 ring-1 ring-line sm:p-8">
                <h2 id="review-title" className="font-display text-lg text-reading">
                  Before you move on
                </h2>
                <div className="prose-ksa prose-sm mt-3" dangerouslySetInnerHTML={{ __html: markdownToHtml(lesson.review) }} />
              </section>
            ) : null}

            {/* The recap closes the unit, so it comes after the lesson's own
                review and before the button that leaves the unit. */}
            {showRecap && unitLabel ? (
              <UnitRecap
                label={unitLabel.label}
                title={unitLabel.title}
                embed={recapEmbed}
                note={unit?.recapNote ?? null}
                lessons={unitLessons.map((l) => l.title)}
                done={unitDone}
              />
            ) : null}

            {files.length && data.hasAccess ? (
              <div className="mt-5 rounded-3xl bg-white p-6 ring-1 ring-line sm:p-8">
                <p className="font-semibold text-reading">Lesson resources</p>
                <ul className="mt-4 space-y-2">
                  {files.map((r) => (
                    <li key={r.id}>
                      <a href={`/api/files/${r.id}${r.allowDownload ? "?download=1" : ""}`} className="flex items-center gap-3 rounded-lg p-2 text-ink hover:bg-mist" target={r.allowDownload ? undefined : "_blank"} rel="noopener">
                        <File size={18} className="text-blue" />
                        <span className="flex-1">{r.label}</span>
                        <span className="text-xs text-muted">{fileSize(r.size)}</span>
                        {r.allowDownload ? <Download size={16} className="text-muted" /> : <span className="text-xs text-muted">View only</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Marking a lesson complete and moving to the next one are two
                different intentions. Next used to be hidden inside the complete
                button, so anyone who had not finished had no way forward. */}
            <div className="mt-12 border-t border-line pt-8">
              {data.hasAccess && data.enrollment ? (
                <div className="flex justify-center">
                  <LessonCompleteButton lessonId={lesson.id} done={data.completed.has(lesson.id)} nextHref={next && canOpen(next) && !data.locked.has(next.id) ? `/learn/${slug}/${next.id}` : null} />
                </div>
              ) : null}

              <nav aria-label="Lessons" className="mt-6 grid gap-3 sm:grid-cols-2">
                {prev && canOpen(prev) ? (
                  <Link
                    href={`/learn/${slug}/${prev.id}`}
                    className="group flex items-center gap-3 rounded-2xl border border-line px-4 py-3.5 transition-colors hover:border-blue/50 hover:bg-blue-50/50"
                  >
                    <ArrowLeft size={18} className="shrink-0 text-blue" />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Previous</span>
                      <span className="block truncate text-reading">{prev.title}</span>
                    </span>
                  </Link>
                ) : (
                  <span className="hidden sm:block" />
                )}

                {next && canOpen(next) && data.locked.has(next.id) ? (
                  /* The way forward is shown, not hidden, with what opens it. */
                  <a
                    href="#workbook-title"
                    className="flex items-center justify-end gap-3 rounded-2xl border border-dashed border-line bg-mist/50 px-4 py-3.5 text-right transition-colors hover:border-blue/50"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Next</span>
                      <span className="block truncate text-muted">
                        {workbookLeft === 1 ? "1 workbook entry to fill in" : `${workbookLeft} workbook entries to fill in`}
                      </span>
                    </span>
                    <Lock size={17} className="shrink-0 text-muted" />
                  </a>
                ) : next && canOpen(next) ? (
                  <Link
                    href={`/learn/${slug}/${next.id}`}
                    className="group flex items-center justify-end gap-3 rounded-2xl border border-line px-4 py-3.5 text-right transition-colors hover:border-blue/50 hover:bg-blue-50/50"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Next</span>
                      <span className="block truncate text-reading">{next.title}</span>
                    </span>
                    <ArrowRight size={18} className="shrink-0 text-blue" />
                  </Link>
                ) : next ? (
                  <Link
                    href={`/courses/${slug}`}
                    className="flex items-center justify-end gap-3 rounded-2xl border border-line px-4 py-3.5 text-right transition-colors hover:border-blue/50 hover:bg-blue-50/50"
                  >
                    <span>
                      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Next</span>
                      <span className="block text-reading">Enrol to continue</span>
                    </span>
                    <ArrowRight size={18} className="shrink-0 text-blue" />
                  </Link>
                ) : (
                  <Link
                    href={`/learn/${slug}/workbook`}
                    className="flex items-center justify-end gap-3 rounded-2xl border border-line px-4 py-3.5 text-right transition-colors hover:border-blue/50 hover:bg-blue-50/50"
                  >
                    <span>
                      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Last lesson</span>
                      <span className="block text-reading">Review your portfolio</span>
                    </span>
                    <ArrowRight size={18} className="shrink-0 text-blue" />
                  </Link>
                )}
              </nav>
            </div>
          </article>
        </main>
      </div>
    </div>
  );
}
