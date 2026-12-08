"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLessonComplete } from "@/app/actions/learning";
import { Check, Lock, X } from "@/components/ui/icons";

/*
 * Marking a lesson complete.
 *
 * The button used to tick the lesson off whatever state the workbook was in,
 * which let a learner reach the end of the course with an empty portfolio and
 * no idea anything was wrong. Now an unfinished workbook stops it and says so.
 *
 * The optimistic tick is gone with it. Showing "Completed" and then taking it
 * back is worse than waiting a moment for the answer, and the answer is now
 * sometimes no.
 */
export function LessonCompleteButton({
  lessonId,
  done,
  nextHref,
  workbookAnchor = "#workbook-title",
}: {
  lessonId: string;
  done: boolean;
  nextHref: string | null;
  workbookAnchor?: string;
}) {
  const [pending, start] = useTransition();
  const [blocked, setBlocked] = useState<{ missing: number; of: number } | null>(null);
  const router = useRouter();

  const click = () =>
    start(async () => {
      const res = await setLessonComplete(lessonId, !done);
      if (!res.ok && "reason" in res && res.reason === "workbook") {
        setBlocked({ missing: res.missing, of: res.of });
        return;
      }
      if (!done && nextHref) router.push(nextHref);
      else router.refresh();
    });

  return (
    <>
      <button
        suppressHydrationWarning
        type="button"
        disabled={pending}
        onClick={click}
        className={`btn ${done ? "btn-ghost text-success" : "btn-primary"}`}
      >
        <Check size={18} />
        {pending ? "Saving…" : done ? "Completed" : nextHref ? "Mark complete and continue" : "Mark complete"}
      </button>

      {blocked ? (
        <WorkbookNeeded
          missing={blocked.missing}
          of={blocked.of}
          anchor={workbookAnchor}
          onClose={() => setBlocked(null)}
        />
      ) : null}
    </>
  );
}

/**
 * The dialog shown when the workbook is not finished.
 *
 * It is written to help rather than to scold: it says how many entries are
 * left, why they matter, and takes the learner straight to them.
 */
function WorkbookNeeded({
  missing,
  of,
  anchor,
  onClose,
}: {
  missing: number;
  of: number;
  anchor: string;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  // Escape closes it, focus starts inside it, and the page behind stays put.
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const items = panel.current.querySelectorAll<HTMLElement>("button, a[href]");
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const written = of - missing;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-ink/45 p-0 backdrop-blur-[2px] sm:place-items-center sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Full width at the bottom on a phone, a centred card on a desktop. */}
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workbook-needed-title"
        className="w-full max-w-lg rounded-t-3xl bg-white p-7 shadow-2xl sm:rounded-3xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue">
            <Lock size={19} />
          </span>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-2 grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-mist hover:text-reading"
          >
            <X size={17} />
          </button>
        </div>

        <h2 id="workbook-needed-title" className="mt-4 font-display text-xl leading-snug text-reading">
          Your workbook for this lesson is not finished
        </h2>
        <p className="mt-2 leading-relaxed text-muted">
          {missing === 1 ? "One entry is" : `${missing} entries are`} still empty. The course builds one portfolio across
          every lesson, so this is the part you take away at the end.
        </p>

        <div className="mt-5 rounded-2xl bg-mist p-4">
          <div className="flex items-baseline justify-between gap-4 text-xs">
            <span className="font-semibold text-reading">
              {written} of {of} written
            </span>
            <span className="text-muted">{missing} to go</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-blue" style={{ width: `${Math.max((written / of) * 100, 3)}%` }} />
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Not yet
          </button>
          <a href={anchor} onClick={onClose} className="btn btn-primary">
            Finish the workbook
          </a>
        </div>

        <p className="mt-4 text-xs text-muted">
          Press <span className="font-semibold">Save my workbook</span> when you are done, and you can stop and come back
          to it later.
        </p>
      </div>
    </div>
  );
}
