import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, IDLE_MINUTES } from "@/lib/auth/session";
import { IdleGuard } from "@/components/auth/idle-guard";
import { getCourseForLearner, getLessonContent } from "@/lib/data/learning";
import { markdownToHtml } from "@/lib/email";
import { toEmbedUrl, cn, moduleLabel } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";
import { LessonCompleteButton } from "@/components/courses/lesson-complete";
import { LessonVideo } from "@/components/courses/lesson-video";
import { PracticeBox } from "@/components/courses/practice-box";
import { WorkbookForm } from "@/components/courses/workbook-form";
import { ClinicBox } from "@/components/courses/clinic-box";
import { DataSaverToggle } from "@/components/ui/data-saver-toggle";
import { ArrowLeft, ArrowRight, Check, Download, File, Lock, Play, X } from "@/components/ui/icons";

const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/*
 * Private page: it is rendered fresh for each signed-in person (the server checks the
 * session and role), so there is no public page for Next.js to prepare in advance.
 * This line tells Next.js that, instead of it warning about "uncached data".
 */
export const instant = false;

export default function LessonPage({ params }: PageProps<"/learn/[slug]/[lessonId]">) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Loading lesson…</div>}>
      <Lesson params={params} />
    </Suspense>
  );
}

async function Lesson({ params }: Pick<PageProps<"/learn/[slug]/[lessonId]">, "params">) {
  const { slug, lessonId } = await params;
  const user = await getCurrentUser();
  const data = await getCourseForLearner(slug, user);
  if (!data) notFound();
  const meta = data.ordered.find((l) => l.id === lessonId);
  if (!meta) notFound();

  // Server-side access check: enrolled learners and admins see everything; others only preview lessons.
  if (!data.hasAccess && !meta.isPreview) {
    redirect(user ? `/courses/${slug}` : `/login?next=${encodeURIComponent(`/learn/${slug}/${lessonId}`)}`);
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

  return (
    <div className="flex min-h-dvh flex-col">
      {/* The course player is where a learner actually sits, so the idle warning
          belongs here too. Without it they could leave a lesson open on a shared
          computer and walk away with the course still on screen. */}
      <IdleGuard minutes={IDLE_MINUTES} />
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="flex h-16 items-center gap-4 px-4 sm:px-6">
          <Logo className="hidden h-7 w-auto sm:block" />
          <span className="hidden h-6 w-px bg-line sm:block" />
          <p className="min-w-0 flex-1 truncate font-display text-lg text-ink">{data.course.title.split(":")[0]}</p>
          {data.hasAccess ? (
            <div className="hidden items-center gap-3 md:flex">
              <div className="h-2 w-40 overflow-hidden rounded-full bg-mist-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Course progress">
                <div className="h-full rounded-full bg-blue" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-sm text-muted">{pct}% complete</span>
            </div>
          ) : null}
          <DataSaverToggle tone="light" className="hidden sm:inline-flex" />
          <Link href={user ? "/dashboard/courses" : `/courses/${slug}`} className="grid size-10 place-items-center rounded-full hover:bg-mist" aria-label="Close the course player">
            <X size={20} />
          </Link>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[340px_1fr]">
        <nav aria-label="Course lessons" className="order-2 border-r border-line bg-white lg:order-1 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto">
          {data.modules.map((mod, i) => (
            <div key={mod.id} className="border-b border-line">
              <p className="bg-mist px-5 py-3 text-sm font-semibold text-ink">
                <span className="text-blue">{moduleLabel(mod.title, i).label}.</span> {moduleLabel(mod.title, i).title}
              </p>
              <ul>
                {mod.lessons.map((l) => {
                  const active = l.id === lessonId;
                  const isDone = data.completed.has(l.id);
                  const open = canOpen(l);
                  return (
                    <li key={l.id}>
                      {open ? (
                        <Link
                          href={`/learn/${slug}/${l.id}`}
                          aria-current={active ? "page" : undefined}
                          className={cn("flex items-start gap-3 px-5 py-3 text-sm transition-colors", active ? "bg-blue-50 text-blue" : "text-ink/85 hover:bg-mist")}
                        >
                          <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", isDone ? "bg-success text-white" : "ring-1 ring-line")}>
                            {isDone ? <Check size={12} /> : <Play size={10} />}
                          </span>
                          <span className="flex-1">{l.title}</span>
                          {l.durationMinutes ? <span className="text-xs text-muted">{l.durationMinutes}m</span> : null}
                        </Link>
                      ) : (
                        <span className="flex items-start gap-3 px-5 py-3 text-sm text-muted">
                          <Lock size={16} className="mt-0.5 shrink-0" />
                          <span className="flex-1">{l.title}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <main id="main" className="order-1 lg:order-2">
          <article className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
            {!data.hasAccess ? (
              <p className="mb-6 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue">
                You are watching a free preview. <Link href={`/courses/${slug}`} className="font-semibold underline">Enrol</Link> to unlock every lesson.
              </p>
            ) : null}
            <p className="text-sm text-muted">
              {lesson.code ? <span className="font-semibold text-blue">{lesson.code}</span> : null}
              {lesson.code ? " · " : ""}Lesson {idx + 1} of {total}
            </p>
            <h1 className="mt-2 text-[clamp(1.9rem,4vw,2.8rem)] leading-tight text-reading">{lesson.title}</h1>
            {words ? (
              <p className="mt-3 text-sm text-muted">
                {Math.max(1, Math.round(words / 200))} min read · text notes use almost no data
              </p>
            ) : null}

            {/* What you should be able to do afterwards, before anything else. */}
            {lesson.outcome ? (
              <p className="mt-6 border-l-2 border-blue pl-4 text-reading">
                <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-blue">Learning outcome</span>
                <span className="mt-1 block leading-relaxed">{lesson.outcome}</span>
              </p>
            ) : null}

            {audio.length ? (
              <div className="mt-8 space-y-3 rounded-[1.25rem] bg-white p-5 ring-1 ring-line">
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

            {lesson.body ? <div className="prose-ksa mt-8" dangerouslySetInnerHTML={{ __html: markdownToHtml(lesson.body) }} /> : null}

            {/* The example sits between the reading and the question: read the
                idea, see it done, then try it. The written description lives
                here too rather than higher up the page, because it describes
                this video, and on a slow connection it replaces it. */}
            {embed || lesson.videoNote ? (
              <div className="mt-10 overflow-hidden rounded-2xl border border-line">
                <h2 className="border-b border-line bg-mist px-5 py-3.5 font-display text-lg text-reading sm:px-6">
                  {embed ? "Watch the example" : "The example, in words"}
                </h2>
                <div className="p-5 sm:p-6">
                  {lesson.videoNote ? (
                    <p className="leading-relaxed text-reading">{lesson.videoNote}</p>
                  ) : null}
                  {embed ? (
                    <div className={`aspect-video overflow-hidden rounded-xl bg-coal ${lesson.videoNote ? "mt-5" : ""}`}>
                      <LessonVideo embed={embed} title={lesson.title} minutes={meta.durationMinutes ?? null} hasLightOption={audio.length > 0 || words > 80} />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Attempt it, then apply it, then check yourself. The same three
                steps close every lesson, so the rhythm is learnable. */}
            {lesson.practice?.question ? (
              <PracticeBox
                lessonId={lesson.id}
                practice={lesson.practice}
                saved={answer?.answer ?? ""}
                savedChoice={answer?.choice ?? null}
                canSave={Boolean(data.enrollment)}
              />
            ) : null}

            {/* The clinic comes before the workbook: the cases are what the
                workbook's record field is a record of. */}
            {lesson.clinic?.cases?.length ? (
              <ClinicBox lessonId={lesson.id} clinic={lesson.clinic} saved={answer?.fields ?? {}} canSave={Boolean(data.enrollment)} />
            ) : null}

            {/* Their own workbook for this lesson, which becomes the Word
                document they download at the end. */}
            {lesson.workbook?.fields?.length ? (
              <WorkbookForm
                lessonId={lesson.id}
                workbook={lesson.workbook}
                saved={answer?.fields ?? {}}
                canSave={Boolean(data.enrollment)}
                portfolioHref={`/learn/${slug}/workbook`}
              />
            ) : null}

            {lesson.review ? (
              <section aria-labelledby="review-title" className="mt-6 rounded-2xl border border-line bg-mist p-6">
                <h2 id="review-title" className="font-display text-lg text-reading">
                  Before you move on
                </h2>
                <div className="prose-ksa prose-sm mt-3" dangerouslySetInnerHTML={{ __html: markdownToHtml(lesson.review) }} />
              </section>
            ) : null}

            {files.length && data.hasAccess ? (
              <div className="mt-10 rounded-[1.25rem] bg-white p-6 ring-1 ring-line">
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
                  <LessonCompleteButton lessonId={lesson.id} done={data.completed.has(lesson.id)} nextHref={next ? `/learn/${slug}/${next.id}` : null} />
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

                {next && canOpen(next) ? (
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
