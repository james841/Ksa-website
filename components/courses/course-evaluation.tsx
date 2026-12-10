"use client";

import { useActionState, useState } from "react";
import { saveCourseEvaluation } from "@/app/actions/evaluation";
import { CONFIRMATION, INTRO, QUESTIONS, type EvalQuestion } from "@/lib/course-evaluation";
import { Check, Sparkle, X } from "@/components/ui/icons";

/*
 * What the learner thought of the course, asked once they have finished it.
 *
 * It opens closed. A thirteen-question form unrolled across the end of the
 * last lesson reads as homework after the homework, so it stays a single card
 * until someone chooses to answer it, and it says how long it takes and that
 * it is optional before they decide.
 *
 * Every question can be left blank, including all of them, and an answer can
 * be changed later. Nothing here touches completion, the portfolio or
 * payment, and the card says so where a learner can see it.
 */
export function CourseEvaluation({
  courseId,
  answered,
  saved,
}: {
  courseId: string;
  /** They have already sent one, and this would replace it. */
  answered: boolean;
  saved: Record<string, string | number>;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(saveCourseEvaluation, null);
  const sent = state?.ok;

  if (sent) {
    return (
      <section className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
        <div className="px-6 py-8 text-center sm:px-10">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#eaf6ef] text-success">
            <Check size={22} />
          </span>
          <p className="mt-4 font-display text-xl text-reading">Thank you for your feedback</p>
          <p className="mx-auto mt-2 max-w-prose leading-relaxed text-muted">{CONFIRMATION}</p>
          <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost btn-sm mt-5">
            Change my answers
          </button>
        </div>
      </section>
    );
  }

  if (!open) {
    return (
      <section className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 px-6 py-6 sm:px-8">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue">
            <Sparkle size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg text-reading">
              {answered ? "You have given your feedback" : "How was this course?"}
            </p>
            <p className="mt-1 max-w-prose leading-relaxed text-muted">
              {answered
                ? "Thank you. You can change your answers at any time."
                : "Two or three minutes, entirely optional, and it has no effect on your certificate or your portfolio."}
            </p>
          </div>
          <button type="button" onClick={() => setOpen(true)} className="btn btn-primary shrink-0">
            {answered ? "Update my feedback" : "Give course feedback"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="evaluation-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
      <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5 sm:px-8">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">Course feedback</p>
          <h2 id="evaluation-title" className="mt-1.5 font-display text-xl leading-snug text-reading">
            Help us make learning better
          </h2>
          <p className="mt-2 max-w-prose leading-relaxed text-muted">{INTRO}</p>
          <p className="mt-2 text-sm text-muted">Two or three minutes. Every question is optional.</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close"
          className="-mr-2 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-mist hover:text-reading"
        >
          <X size={17} />
        </button>
      </div>

      <form action={action} className="px-6 py-6 sm:px-8">
        <input type="hidden" name="courseId" value={courseId} />

        {QUESTIONS.map((q, i) => (
          <div key={q.id}>
            {q.section ? (
              <p className={`text-xs font-bold uppercase tracking-[0.12em] text-blue ${i === 0 ? "" : "mt-9"}`}>{q.section}</p>
            ) : null}
            <Question q={q} saved={saved[q.id]} underHeading={Boolean(q.section)} />
          </div>
        ))}

        <p className="mt-8 rounded-2xl bg-mist p-4 text-sm leading-relaxed text-muted">
          Your answers do not affect your course completion, your portfolio or anything you have paid for. Please leave
          out anything confidential or that identifies someone else.
        </p>

        {state && !state.ok ? <p className="mt-4 text-sm font-semibold text-danger">{state.message}</p> : null}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" disabled={pending}>
            {pending ? "Sending…" : "Send my feedback"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost" disabled={pending}>
            Not now
          </button>
        </div>
      </form>
    </section>
  );
}

/** One question, with the shape of answer it takes. */
function Question({ q, saved, underHeading }: { q: EvalQuestion; saved?: string | number; underHeading: boolean }) {
  // A question sitting under its section heading needs a small gap, not the
  // full space that separates one question from the next.
  const gap = underHeading ? "mt-1.5" : "mt-6";
  const was = saved === undefined ? "" : String(saved);

  if (q.kind === "text") {
    return (
      <div className={gap}>
        <label className="field-label text-reading" htmlFor={q.id}>
          {q.prompt}
        </label>
        <textarea id={q.id} name={q.id} rows={3} defaultValue={was} className="field" placeholder="Optional" />
      </div>
    );
  }

  return (
    <fieldset className={gap}>
      <legend className="font-semibold leading-snug text-reading">{q.prompt}</legend>
      {/* Wide enough to tap on a phone, and the whole label is the target. */}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {q.options?.map((o) => (
          <label
            key={o.value}
            className="group relative cursor-pointer rounded-xl border border-line bg-white px-3.5 py-2 text-sm text-reading transition-colors hover:border-blue/50 hover:bg-blue-50/50 has-checked:border-blue has-checked:bg-blue has-checked:text-white"
          >
            <input type="radio" name={q.id} value={o.value} defaultChecked={was === o.value} className="sr-only" />
            {q.kind === "likert" && o.value !== "NA" ? (
              <span className="mr-1.5 font-bold opacity-60 group-has-checked:opacity-80">{o.value}</span>
            ) : null}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
