"use client";

import { useActionState, useState } from "react";
import { saveLessonAnswer } from "@/app/actions/learning";
import type { LessonPractice } from "@/lib/db/schema";
import { Check } from "@/components/ui/icons";

/*
 * "Pause and practise": one question, attempted before moving on.
 *
 * Two shapes, decided by the content, never guessed:
 *
 *   The author gave options and marked the right one → tick one, and the
 *   answer is checked on screen with the author's own explanation.
 *
 *   The author only wrote a question → the learner answers in their own
 *   words and it is saved. No score is invented, because the course author
 *   did not supply one, and a made-up "correct answer" would be worse than
 *   none at all.
 *
 * Either way the attempt is kept, so coming back to the lesson shows what
 * they said last time. These attempts are the start of the portfolio the
 * course builds towards.
 */
export function PracticeBox({
  lessonId,
  practice,
  saved,
  savedChoice,
  canSave,
}: {
  lessonId: string;
  practice: LessonPractice;
  saved: string;
  savedChoice: number | null;
  canSave: boolean;
}) {
  const hasOptions = Array.isArray(practice.options) && practice.options.length > 0;
  const marked = typeof practice.answerIndex === "number";
  const [picked, setPicked] = useState<number | null>(savedChoice);
  const [checked, setChecked] = useState(savedChoice !== null);
  const [state, action, pending] = useActionState(saveLessonAnswer, null);
  const stored = state?.ok ? state.answer : saved;

  return (
    <section aria-labelledby="practice-title" className="mt-10 overflow-hidden rounded-[1.25rem] border border-blue/30">
      <h2 id="practice-title" className="flex items-center gap-2.5 border-b border-blue/20 bg-blue-50 px-6 py-4 font-display text-lg text-ink">
        <span aria-hidden className="grid size-7 place-items-center rounded-full bg-blue text-sm font-bold text-white">?</span>
        Pause and practise
      </h2>

      <div className="space-y-5 px-6 py-6">
        <div className="prose-ksa prose-sm" dangerouslySetInnerHTML={{ __html: questionHtml(practice.question) }} />

        {hasOptions ? (
          <div className="space-y-2.5">
            {practice.options!.map((opt, i) => {
              const right = marked && i === practice.answerIndex;
              const chosen = picked === i;
              const tone = !checked
                ? chosen
                  ? "border-blue bg-blue-50"
                  : "border-line hover:border-blue/50"
                : right
                  ? "border-success bg-[#e8f5ee]"
                  : chosen
                    ? "border-[#e4b9b9] bg-[#fdf4f4]"
                    : "border-line opacity-60";
              return (
                <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors ${tone}`}>
                  <input
                    type="radio"
                    name="practice-option"
                    className="mt-1 size-4 accent-[var(--color-blue)]"
                    checked={chosen}
                    onChange={() => {
                      setPicked(i);
                      setChecked(false);
                    }}
                  />
                  <span className="flex-1 text-ink">
                    <strong className="mr-1.5 font-display">{String.fromCharCode(65 + i)}.</strong>
                    {opt}
                  </span>
                  {checked && right ? <Check size={18} className="mt-0.5 shrink-0 text-success" /> : null}
                </label>
              );
            })}

            {marked ? (
              <>
                <button type="button" onClick={() => setChecked(true)} disabled={picked === null} className="btn btn-primary btn-sm mt-1 disabled:opacity-50">
                  Check my answer
                </button>
                {checked ? (
                  <p className={`mt-3 rounded-xl px-4 py-3 text-sm ${picked === practice.answerIndex ? "bg-[#e8f5ee] text-success" : "bg-mist text-ink"}`}>
                    {picked === practice.answerIndex ? "That is the one. " : "Not that one. "}
                    {practice.explanation ?? (picked === practice.answerIndex ? "" : `The intended answer is ${String.fromCharCode(65 + practice.answerIndex!)}.`)}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}

        {/* Answering in your own words. Always offered: even a tick-one question
            is worth a sentence of reasoning, which is the actual skill here. */}
        {canSave ? (
          <form action={action} className="space-y-3">
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="choice" value={picked ?? ""} />
            <label className="block">
              <span className="field-label">{hasOptions ? "Why did you choose that? (saved to your course record)" : "Your answer (saved to your course record)"}</span>
              <textarea
                name="answer"
                rows={hasOptions ? 3 : 5}
                defaultValue={stored}
                className="field"
                placeholder="Write as much or as little as you want. You can come back and change it."
              />
            </label>
            <div className="flex items-center gap-3">
              <button className="btn btn-dark btn-sm" disabled={pending}>
                {pending ? "Saving…" : "Save my answer"}
              </button>
              {state?.ok ? (
                <span className="flex items-center gap-1.5 text-sm text-success">
                  <Check size={16} /> Saved
                </span>
              ) : null}
              {state && !state.ok ? <span className="text-sm text-ink">{state.message}</span> : null}
            </div>
          </form>
        ) : (
          <p className="rounded-xl bg-mist px-4 py-3 text-sm text-muted">Enrol on the course to save your answers and build your portfolio.</p>
        )}
      </div>
    </section>
  );
}

/**
 * The question as the author typed it. Lines that begin "A." or "1." become a
 * list so the choices are readable, and nothing else is touched.
 */
function questionHtml(q: string) {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return q
    .split(/\n{2,}/)
    .map((para) => {
      const line = para.trim();
      const option = /^([A-F]|\d+)\.\s+([\s\S]*)$/.exec(line);
      if (option) return `<p class="pl-5 -indent-5"><strong>${escape(option[1])}.</strong> ${escape(option[2])}</p>`;
      if (line.startsWith("- ")) {
        const items = line.split(/\n- /).map((i) => `<li>${escape(i.replace(/^- /, ""))}</li>`).join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${escape(line)}</p>`;
    })
    .join("");
}
