"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Lock, Play, X } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/*
 * The course contents: a collapsible unit list on desktop, and the same list
 * behind a floating "Contents" button on a phone.
 *
 * Before this, all eight units were expanded at once, so the panel was a flat
 * wall of twenty-four titles with no sense of where you were. On a phone it was
 * worse: the list sat underneath the lesson, so finding the next lesson meant
 * scrolling past the whole one you had just read.
 *
 * Each unit now shows how much of it is done, and only the unit you are in
 * opens by default.
 */
export type ContentsUnit = {
  id: string;
  label: string;
  title: string;
  /** `locked` means an earlier workbook is unfinished, not that it is paid for. */
  lessons: { id: string; title: string; open: boolean; done: boolean; locked?: boolean }[];
  /**
   * The unit recap lives at the foot of the unit's last lesson. Listing it
   * here as its own row gives a learner revising a way back to it without
   * remembering which lesson it was under.
   */
  recap?: { lessonId: string; open: boolean } | null;
};

export function CourseContents({ units, slug, lessonId }: { units: ContentsUnit[]; slug: string; lessonId: string }) {
  const [open, setOpen] = useState(false);
  const lessonCount = units.reduce((n, u) => n + u.lessons.length, 0);
  const doneCount = units.reduce((n, u) => n + u.lessons.filter((l) => l.done).length, 0);
  const anyLocked = units.some((u) => u.lessons.some((l) => l.locked));
  const pct = lessonCount ? Math.round((doneCount / lessonCount) * 100) : 0;

  const list = (
    <>
      {/* How far through the course you are, before the list of what is in it. */}
      <div className="border-b border-line px-4 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Course content</p>
          <p className="text-xs font-semibold tabular-nums text-blue">{pct}%</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist-200">
          {pct > 0 ? <div className="h-full rounded-full bg-blue" style={{ width: `${pct}%` }} /> : null}
        </div>
        <p className="mt-2 text-xs text-muted">
          {doneCount} of {lessonCount} lessons done · {units.length} unit{units.length === 1 ? "" : "s"}
        </p>
      </div>
      {units.map((unit, i) => {
        const done = unit.lessons.filter((l) => l.done).length;
        const here = unit.lessons.some((l) => l.id === lessonId);
        const shut = unit.lessons.every((l) => l.locked);
        return (
          <details key={unit.id} open={here} className="group border-b border-line">
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 hover:bg-mist [&::-webkit-details-marker]:hidden",
                shut && "opacity-60",
              )}
            >
              <UnitRing n={i + 1} done={done} total={unit.lessons.length} />
              <span className="min-w-0 flex-1">
                {/* The unit is named before it is described. A bare "1" told a
                    learner nothing about where they were. */}
                <span className="block text-[0.7rem] font-bold uppercase tracking-[0.1em] text-blue">
                  {unit.label}
                  <span className="font-semibold text-muted">
                    {" · "}
                    {done} of {unit.lessons.length} done
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-sm font-semibold text-reading">{unit.title}</span>
              </span>
              <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <ul className="pb-1">
              {unit.lessons.map((l, n) => {
                const active = l.id === lessonId;
                const row = "flex items-center gap-3 border-l-[3px] py-2.5 pl-4 pr-4 text-sm transition-colors";
                /*
                 * Unit and lesson together: 1.2 is the second lesson of unit one.
                 * A plain 2 repeated in every unit gave a learner no way to say
                 * where they were, and "Unit 1 Lesson 2" will not fit a panel
                 * this narrow, so it is set the way sections are numbered.
                 */
                const ref = `${i + 1}.${n + 1}`;
                const bullet = cn(
                  "grid h-5 shrink-0 place-items-center rounded px-1 text-[0.65rem] font-bold tabular-nums",
                  l.done ? "bg-success text-white" : active ? "bg-blue text-white" : "text-muted ring-1 ring-line",
                );
                return (
                  <li key={l.id}>
                    {l.open ? (
                      <Link
                        href={`/learn/${slug}/${l.id}`}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={cn(row, active ? "border-blue bg-blue-50 font-semibold text-blue" : "border-transparent text-reading hover:bg-mist")}
                      >
                        <span className={bullet}>{ref}</span>
                        <span className="min-w-0 flex-1 leading-snug">{l.title}</span>
                        {l.done ? <Check size={14} className="shrink-0 text-success" /> : null}
                      </Link>
                    ) : (
                      /* A locked lesson keeps its number, so the numbering
                         still reads straight down the panel, and the padlock
                         sits at the end where the tick would be. */
                      <span
                        className={cn(row, "border-transparent text-muted/75")}
                        title={l.locked ? "Fill in the workbook of the lesson before this one to open it" : undefined}
                      >
                        <span className={cn(bullet, "opacity-60")}>{ref}</span>
                        <span className="min-w-0 flex-1 leading-snug">{l.title}</span>
                        <Lock size={12} className="shrink-0 text-muted/70" />
                      </span>
                    )}
                  </li>
                );
              })}

              {/* The recap is not a lesson, so it is not numbered with them.
                  It reads as the thing that closes the unit. */}
              {unit.recap ? (
                <li>
                  {unit.recap.open ? (
                    <Link
                      href={`/learn/${slug}/${unit.recap.lessonId}#unit-recap`}
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 border-l-[3px] border-transparent py-2.5 pl-4 pr-4 text-sm text-reading transition-colors hover:bg-mist"
                    >
                      <span className="grid size-5 shrink-0 place-items-center rounded bg-ink text-white">
                        <Play size={10} />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug font-medium">Unit recap</span>
                    </Link>
                  ) : (
                    <span className="flex items-center gap-3 border-l-[3px] border-transparent py-2.5 pl-4 pr-4 text-sm text-muted/75">
                      <span className="grid size-5 shrink-0 place-items-center rounded text-muted/70 ring-1 ring-line">
                        <Play size={10} />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">Unit recap</span>
                      <Lock size={12} className="shrink-0 text-muted/70" />
                    </span>
                  )}
                </li>
              ) : null}
            </ul>
          </details>
        );
      })}
      {/* Said once at the bottom, rather than on every locked row. */}
      {anyLocked ? (
        <p className="flex items-start gap-2 px-4 py-4 text-xs leading-relaxed text-muted">
          <Lock size={13} className="mt-0.5 shrink-0" />
          <span>Each lesson opens once you have filled in the workbook of the one before it.</span>
        </p>
      ) : null}
    </>
  );

  return (
    <>
      <nav aria-label="Course lessons" className="hidden border-r border-line bg-white lg:block lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto">
        {list}
      </nav>

      {/* On a phone the list is one tap away instead of a mile of scrolling. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-lg lg:hidden"
      >
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
          <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
        </svg>
        Contents
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close the contents" onClick={() => setOpen(false)} className="absolute inset-0 bg-coal/45" />
          <nav aria-label="Course lessons" className="absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-display text-reading">Course content</p>
              <button type="button" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-mist" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{list}</div>
          </nav>
        </div>
      ) : null}
    </>
  );
}

/** A unit's number, with how much of it is finished drawn around it. */
function UnitRing({ n, done, total }: { n: number; done: number; total: number }) {
  const C = 2 * Math.PI * 15.5;
  const pct = total ? done / total : 0;
  return (
    <span className="relative grid size-9 shrink-0 place-items-center">
      <svg aria-hidden viewBox="0 0 36 36" className="absolute size-9 -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--color-mist-200)" strokeWidth="3" />
        {/* A round cap on a zero-length arc draws a stray dot, so at zero there
            is simply no arc. */}
        {pct > 0 ? <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--color-blue)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${pct * C} ${C}`} /> : null}
      </svg>
      <span className="relative text-[0.7rem] font-bold text-ink">{n}</span>
    </span>
  );
}
