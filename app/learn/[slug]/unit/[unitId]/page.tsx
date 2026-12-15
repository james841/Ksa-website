import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, IDLE_MINUTES } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { IdleGuard } from "@/components/auth/idle-guard";
import { getCourseForLearner } from "@/lib/data/learning";
import { intakeDone } from "@/lib/data/intake";
import { toEmbedUrl, moduleLabel } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";
import { LessonVideo } from "@/components/courses/lesson-video";
import { CourseContents } from "@/components/courses/course-contents";
import { DataSaverToggle } from "@/components/ui/data-saver-toggle";
import { ArrowRight, Check, Clock, Edit, Lock, Play, X } from "@/components/ui/icons";

/*
 * The unit opener.
 *
 * A unit used to be nothing but a fold in the contents list: open it and you
 * got three lesson titles. The recap video sat at the far end of the third
 * lesson, which meant the one video that explains what a unit is *for* was
 * the last thing a learner met, long after they needed it.
 *
 * So a unit is now somewhere you can actually go. Clicking a unit brings you
 * here: the video first, then the lessons it covers, then the way in. It is
 * the pattern every well-built course uses, for a reason - a learner who
 * knows where a unit is heading reads its lessons differently.
 *
 * The page is deliberately dark where the lessons are light. Opening a unit
 * should feel like the curtain going up, not like loading another document.
 */

export const instant = false;

export default function UnitPage({ params }: PageProps<"/learn/[slug]/unit/[unitId]">) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Opening the unit…</div>}>
      <Unit params={params} />
    </Suspense>
  );
}

async function Unit({ params }: Pick<PageProps<"/learn/[slug]/unit/[unitId]">, "params">) {
  const { slug, unitId } = await params;
  const user = await getCurrentUser();
  const data = await getCourseForLearner(slug, user);
  if (!data) notFound();

  const index = data.modules.findIndex((m) => m.id === unitId);
  const unit = data.modules[index];
  if (!unit) notFound();

  // Same gates as a lesson: the unit opener is part of the course, not a way round it.
  if (!data.hasAccess) {
    redirect(user ? `/courses/${slug}` : `/login?next=${encodeURIComponent(`/learn/${slug}/unit/${unitId}`)}`);
  }
  if (data.enrollment && !(await intakeDone(user!.id, data.course.id))) redirect(`/learn/${slug}/start`);

  const isAdmin = can(user?.staffRole, "courses");
  const { label, title } = moduleLabel(unit.title, index);
  const embed = toEmbedUrl(unit.recapVideoUrl);

  const lessons = unit.lessons.map((l) => ({
    id: l.id,
    title: l.title,
    minutes: l.durationMinutes,
    done: data.completed.has(l.id),
    locked: data.locked.has(l.id),
  }));
  const done = lessons.filter((l) => l.done).length;
  const minutes = lessons.reduce((n, l) => n + (l.minutes ?? 0), 0);

  /*
   * Where the button sends them: the first lesson they have not finished and
   * can still open, falling back to the first lesson of the unit. A learner
   * returning to a unit they are halfway through should not be sent back to
   * the beginning of it.
   */
  const next = lessons.find((l) => !l.done && !l.locked) ?? lessons.find((l) => !l.locked) ?? lessons[0];
  const started = done > 0;
  const finished = lessons.length > 0 && done === lessons.length;

  return (
    <div className="flex min-h-dvh flex-col">
      <IdleGuard minutes={IDLE_MINUTES} />

      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <Logo className="hidden h-7 w-auto sm:block" />
          <span className="hidden h-6 w-px bg-line sm:block" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[0.95rem] leading-tight text-reading">{data.course.title.split(":")[0]}</p>
            <p className="truncate text-xs text-muted">
              {label} · {lessons.length} lesson{lessons.length === 1 ? "" : "s"}
            </p>
          </div>
          <DataSaverToggle tone="light" className="hidden sm:inline-flex" />
          <Link href={user ? "/dashboard/courses" : `/courses/${slug}`} className="grid size-10 place-items-center rounded-full hover:bg-mist" aria-label="Close the course player">
            <X size={20} />
          </Link>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[320px_1fr]">
        <CourseContents
          slug={slug}
          lessonId=""
          unitId={unit.id}
          units={data.modules.map((mod, i) => {
            const ml = moduleLabel(mod.title, i);
            return {
              id: mod.id,
              label: ml.label,
              title: ml.title,
              lessons: mod.lessons.map((l) => ({
                id: l.id,
                title: l.title,
                open: !data.locked.has(l.id),
                done: data.completed.has(l.id),
                locked: data.locked.has(l.id),
              })),
              recap: { hasVideo: Boolean(mod.recapVideoUrl || mod.recapNote) },
            };
          })}
        />

        <main id="main" className="bg-mist pb-24 lg:pb-12">
          <div className="mx-auto max-w-[52rem] px-4 py-8 sm:px-8 sm:py-10">
            {/*
             * The hero. The unit's own number is set huge and faint behind the
             * words: eight units in one navy palette look alike at a glance,
             * and the numeral is what tells them apart.
             */}
            <section className="relative overflow-hidden rounded-3xl bg-ink text-white ring-1 ring-ink">
              <span aria-hidden className="pointer-events-none absolute -right-5 -top-14 select-none font-display text-[12rem] leading-none text-white/[0.06] sm:text-[15rem]">
                {index + 1}
              </span>

              <div className="relative px-6 pb-7 pt-7 sm:px-9 sm:pb-8 sm:pt-9">
                <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold uppercase tracking-[0.14em] text-sky">
                  {finished ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Check size={14} /> {label} complete
                    </span>
                  ) : (
                    <span>{label}</span>
                  )}
                  <span className="font-semibold normal-case tracking-normal text-white/55">
                    {done} of {lessons.length} lessons done
                    {minutes ? ` · about ${minutes} min` : ""}
                  </span>
                </p>

                <h1 className="mt-2.5 max-w-2xl font-display text-[clamp(1.6rem,3.6vw,2.3rem)] leading-[1.15] tracking-tight text-white">{title}</h1>
                {unit.summary ? <p className="mt-3 max-w-prose leading-relaxed text-sky/90">{unit.summary}</p> : null}

                {/* The unit's own progress, not the whole course's. */}
                {lessons.length ? (
                  <div
                    className="mt-5 flex gap-1.5"
                    role="progressbar"
                    aria-valuenow={done}
                    aria-valuemin={0}
                    aria-valuemax={lessons.length}
                    aria-label={`${label} progress`}
                  >
                    {lessons.map((l) => (
                      <span key={l.id} className={`h-1.5 flex-1 rounded-full ${l.done ? "bg-sky" : "bg-white/15"}`} />
                    ))}
                  </div>
                ) : null}
              </div>

              {/*
               * The recap video, flush to the edges so the panel ends on the
               * picture. Nothing is downloaded until it is pressed.
               */}
              {embed ? (
                <div className="relative aspect-video bg-coal">
                  <LessonVideo key={`unit-${unit.id}`} embed={embed} title={`${label} recap: ${title}`} hasLightOption={Boolean(unit.recapNote)} />
                </div>
              ) : unit.recapNote ? (
                <div className="relative border-t border-white/10 px-6 py-6 sm:px-9">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-sky">What this unit covers</p>
                  <p className="mt-2 max-w-prose leading-relaxed text-white/90">{unit.recapNote}</p>
                </div>
              ) : isAdmin ? (
                /*
                 * Staff only. A learner is never shown an empty frame where a
                 * video should be, but whoever runs the course should see at a
                 * glance which units are still missing one, and get there in
                 * one click.
                 */
                <div className="relative border-t border-white/10 px-6 py-6 sm:px-9">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-sky/80">
                    <Play size={13} /> No recap video yet
                  </p>
                  <p className="mt-2 max-w-prose text-sm leading-relaxed text-white/70">
                    Learners do not see this box. Add the unit&rsquo;s video and it plays right here, the moment they open the unit.
                  </p>
                  <Link
                    href={`/admin/courses/${data.course.id}#unit-${unit.id}`}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-sm font-semibold text-white hover:bg-white/20"
                  >
                    <Edit size={14} /> Add the recap video
                  </Link>
                </div>
              ) : null}
            </section>

            {/* The way in, directly under the video. */}
            {next ? (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link href={`/learn/${slug}/${next.id}`} className="btn btn-primary">
                  {finished ? "Read the unit again" : started ? "Carry on with this unit" : "Start the first lesson"} <ArrowRight size={16} />
                </Link>
                <p className="text-sm text-muted">
                  {finished ? "Every lesson in this unit is done." : started ? `Next up: ${next.title}` : `First up: ${next.title}`}
                </p>
              </div>
            ) : null}

            {/*
             * The lessons as a track rather than a list. Three rows joined by a
             * line read as one unit with an order to it; three separate cards
             * read as three unrelated things.
             */}
            <section aria-labelledby="unit-lessons" className="mt-8">
              <h2 id="unit-lessons" className="font-display text-lg text-reading">
                What is in this unit
              </h2>

              <ol className="mt-3.5 space-y-2.5">
                {lessons.map((l, n) => {
                  const body = (
                    <>
                      <span className="relative shrink-0">
                        {/* The line joining one lesson to the next. */}
                        {n < lessons.length - 1 ? <span aria-hidden className="absolute left-1/2 top-full h-[calc(0.625rem+1px)] w-px -translate-x-1/2 bg-line" /> : null}
                        <span
                          className={`grid size-9 place-items-center rounded-full text-sm font-bold tabular-nums ${
                            l.done ? "bg-success text-white" : l.locked ? "bg-mist text-muted/70" : "bg-blue text-white"
                          }`}
                        >
                          {l.done ? <Check size={16} /> : l.locked ? <Lock size={14} /> : n + 1}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.7rem] font-bold uppercase tracking-[0.1em] text-muted">
                          Lesson {n + 1}
                          {l.done ? <span className="ml-2 font-semibold normal-case tracking-normal text-success">Done</span> : null}
                        </span>
                        <span className="mt-0.5 block font-semibold leading-snug text-reading">{l.title}</span>
                        {l.locked ? (
                          <span className="mt-1 block text-xs leading-relaxed text-muted">Fill in the workbook of the lesson before this one to open it.</span>
                        ) : null}
                      </span>
                      {l.minutes ? (
                        <span className="hidden shrink-0 items-center gap-1.5 text-xs font-medium text-muted sm:flex">
                          <Clock size={13} /> {l.minutes} min
                        </span>
                      ) : null}
                      {l.locked ? null : <ArrowRight size={16} className="shrink-0 text-muted" />}
                    </>
                  );
                  const shell = "flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-line sm:px-5";
                  return (
                    <li key={l.id}>
                      {l.locked ? (
                        <div className={`${shell} opacity-70`}>{body}</div>
                      ) : (
                        <Link href={`/learn/${slug}/${l.id}`} className={`${shell} transition-colors hover:bg-blue-50/60 hover:ring-blue/30`}>
                          {body}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
