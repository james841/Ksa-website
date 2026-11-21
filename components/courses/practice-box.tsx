"use client";

import { useActionState, useState } from "react";
import { saveLessonAnswer } from "@/app/actions/learning";
import type { LessonPractice } from "@/lib/db/schema";
import { Check } from "@/components/ui/icons";

/*
 * "Pause and practise": one question, attempted before moving on.
 *
 * The question is shown the way a question normally is: the question itself,
 * then the choices, each one its own box you can tick. The author's wording is
 * never changed, only laid out.
 *
 * Three shapes, decided by the content and never guessed:
 *
 *   Choices with a marked answer  → tick one, then check it, with the author's
 *                                   own explanation.
 *   Choices with no marked answer → tick one and say why. The choice is saved,
 *                                   and nothing is marked right or wrong,
 *                                   because the course author did not say which
 *                                   is right and an invented answer teaches the
 *                                   wrong thing.
 *   No choices                    → answer in your own words.
 *
 * Either way the attempt is kept, so returning to the lesson shows what they
 * said last time. These attempts are the start of the portfolio the course
 * builds towards.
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
  const options = practice.options ?? [];
  const hasOptions = options.length > 0;
  const marked = typeof practice.answerIndex === "number";
  const [picked, setPicked] = useState<number | null>(savedChoice);
  const [checked, setChecked] = useState(savedChoice !== null && marked);
  const [state, action, pending] = useActionState(saveLessonAnswer, null);
  const stored = state?.ok ? state.answer : saved;
  const right = marked && picked === practice.answerIndex;

  return (
    <section aria-labelledby="practice-title" className="mt-12 overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-mist px-5 py-4 sm:px-6">
        <h2 id="practice-title" className="font-display text-lg text-ink">
          Pause and practise
        </h2>
        <span className="text-sm text-muted">{hasOptions ? "Pick one" : "Write your answer"}</span>
      </div>

      <form action={action} className="px-5 py-6 sm:px-6">
        <input type="hidden" name="lessonId" value={lessonId} />
        <input type="hidden" name="choice" value={picked ?? ""} />

        <div className="prose-ksa prose-sm text-ink" dangerouslySetInnerHTML={{ __html: paragraphs(practice.question) }} />

        {hasOptions ? (
          <ul className="mt-5 space-y-2.5">
            {options.map((opt, i) => {
              const chosen = picked === i;
              const isAnswer = marked && i === practice.answerIndex;
              // Before checking, only the learner's own choice is highlighted.
              // After checking, the marked answer is named and a wrong pick is
              // shown as wrong. With no marked answer nothing is ever reddened.
              const tone = checked
                ? isAnswer
                  ? "border-success bg-[#edf7f1]"
                  : chosen
                    ? "border-[#e0b4b4] bg-[#fdf5f5]"
                    : "border-line opacity-55"
                : chosen
                  ? "border-blue bg-blue-50 ring-1 ring-blue"
                  : "border-line bg-white hover:border-blue/45 hover:bg-blue-50/40";
              return (
                <li key={i}>
                  <label
                    className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue ${tone}`}
                  >
                    <input
                      type="radio"
                      name="practice-option"
                      className="sr-only"
                      checked={chosen}
                      onChange={() => {
                        setPicked(i);
                        setChecked(false);
                      }}
                    />
                    <span
                      aria-hidden
                      className={`grid size-7 shrink-0 place-items-center rounded-lg border text-sm font-bold transition-colors ${
                        chosen ? "border-blue bg-blue text-white" : "border-line bg-white text-muted"
                      }`}
                    >
                      {checked && isAnswer ? <Check size={15} /> : String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1 pt-0.5 leading-relaxed text-ink">{opt}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}

        {/* What to do with the choice, in the author's words. */}
        {practice.task ? <p className="mt-4 leading-relaxed text-ink">{practice.task}</p> : null}

        {marked && hasOptions ? (
          <>
            <button type="button" onClick={() => setChecked(true)} disabled={picked === null} className="btn btn-ghost btn-sm mt-4 disabled:opacity-45">
              Check my answer
            </button>
            {checked ? (
              <p className={`mt-3 rounded-xl px-4 py-3 text-sm leading-relaxed ${right ? "bg-[#edf7f1] text-success" : "bg-mist text-ink"}`}>
                <strong className="font-semibold">{right ? "That is the one. " : "Not that one. "}</strong>
                {practice.explanation ?? (right ? "" : `The intended answer is ${String.fromCharCode(65 + practice.answerIndex!)}.`)}
              </p>
            ) : null}
          </>
        ) : null}

        {/* Writing it out is the actual skill, so the box is offered either way. */}
        <div className="mt-6 border-t border-line pt-5">
          <label className="block">
            <span className="field-label">{hasOptions ? "Why that one?" : "Your answer"}</span>
            <textarea
              name="answer"
              rows={hasOptions ? 3 : 6}
              defaultValue={stored}
              disabled={!canSave}
              className="field disabled:bg-mist disabled:text-muted"
              placeholder={canSave ? "As much or as little as you want. You can come back and change it." : "Enrol to write and save your answer."}
            />
          </label>

          {canSave ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <button className="btn btn-dark btn-sm" disabled={pending}>
                {pending ? "Saving…" : "Save my answer"}
              </button>
              {state?.ok ? (
                <span className="flex items-center gap-1.5 text-sm text-success">
                  <Check size={16} /> Saved to your portfolio
                </span>
              ) : (
                <span className="text-sm text-muted">Kept in your course record. Not marked.</span>
              )}
              {state && !state.ok ? <span className="text-sm text-ink">{state.message}</span> : null}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">Enrol on the course to save your answers and build your portfolio.</p>
          )}
        </div>
      </form>
    </section>
  );
}

/** The author's question, as paragraphs. Lines beginning "- " become a list. */
function paragraphs(q: string) {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return q
    .split(/\n{2,}/)
    .map((para) => {
      const line = para.trim();
      if (!line) return "";
      if (line.startsWith("- ")) {
        const items = line
          .split(/\n- /)
          .map((i) => `<li>${escape(i.replace(/^- /, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      // A numbered list of things to work through, kept as the author typed it.
      if (/^\d+\.\s/.test(line)) {
        return `<p class="pl-6 -indent-6">${escape(line).replace(/\n/g, "<br />")}</p>`;
      }
      return `<p>${escape(line)}</p>`;
    })
    .join("");
}
