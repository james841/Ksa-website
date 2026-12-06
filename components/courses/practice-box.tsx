"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveLessonAnswer } from "@/app/actions/learning";
import type { LessonPractice } from "@/lib/db/schema";
import { Check, X } from "@/components/ui/icons";
import { PracticeActivityBox } from "@/components/courses/practice-activity";

/*
 * "Pause and practise": one question, attempted before moving on.
 *
 * Picking an option answers it. There is no second button to press: the choice
 * is saved and the course author's explanation opens underneath straight away,
 * which is the whole point of practice before feedback. Learners who had to
 * pick, then press "check", then read, mostly picked and moved on.
 *
 * Where the author marked a correct option the choice is marked right or wrong.
 * Where they did not, the explanation still opens and nothing is scored,
 * because inventing a right answer teaches the wrong thing.
 *
 * Questions with no options are answered in writing, and the explanation opens
 * once the answer is saved, so nobody reads the model answer before trying.
 */
export function PracticeBox({
  lessonId,
  practice,
  saved,
  savedChoice,
  fields,
  canSave,
}: {
  lessonId: string;
  practice: LessonPractice;
  saved: string;
  savedChoice: number | null;
  fields: Record<string, string>;
  canSave: boolean;
}) {
  // A lesson with a staged activity runs that instead of the single question.
  if (practice.activity?.stages?.length) {
    return <PracticeActivityBox lessonId={lessonId} activity={practice.activity} saved={fields} canSave={canSave} />;
  }

  const options = practice.options ?? [];
  const hasOptions = options.length > 0;
  const marked = typeof practice.answerIndex === "number";
  const [picked, setPicked] = useState<number | null>(savedChoice);
  const [state, action, pending] = useActionState(saveLessonAnswer, null);
  const formRef = useRef<HTMLFormElement>(null);
  const choiceRef = useRef<HTMLInputElement>(null);

  // Written answers reveal the explanation once saved; a choice reveals it the
  // moment it is made, including one restored from a previous visit.
  const answered = hasOptions ? picked !== null : Boolean(state?.ok || saved.trim());
  const right = marked && picked === practice.answerIndex;

  // Saving the choice is the form's job, so the hidden field has to carry the
  // new value before the submit rather than on the next render.
  useEffect(() => {
    if (!hasOptions || picked === null || !canSave) return;
    if (choiceRef.current) choiceRef.current.value = String(picked);
    formRef.current?.requestSubmit();
  }, [picked, hasOptions, canSave]);

  return (
    <section aria-labelledby="practice-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
      <div className="border-b border-line px-6 py-4 sm:px-8">
        <h2 id="practice-title" className="font-display text-lg text-reading">
          Pause and practise
        </h2>
      </div>

      <form ref={formRef} action={action} className="p-6 sm:p-8">
        <input type="hidden" name="lessonId" value={lessonId} />
        <input ref={choiceRef} type="hidden" name="choice" defaultValue={savedChoice ?? ""} />

        <div className="prose-ksa prose-sm" dangerouslySetInnerHTML={{ __html: paragraphs(practice.question) }} />

        {hasOptions ? (
          <ul className="mt-5 space-y-2.5">
            {options.map((opt, i) => {
              const chosen = picked === i;
              const isAnswer = marked && i === practice.answerIndex;
              const tone = !answered
                ? "border-line bg-white hover:border-blue/45 hover:bg-blue-50/40"
                : isAnswer
                  ? "border-success bg-[#edf7f1]"
                  : chosen
                    ? "border-[#e0b4b4] bg-[#fdf5f5]"
                    : marked
                      ? "border-line opacity-55"
                      : chosen
                        ? "border-blue bg-blue-50"
                        : "border-line opacity-70";
              return (
                <li key={i}>
                  <label
                    className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue ${tone}`}
                  >
                    <input type="radio" name="practice-option" className="sr-only" checked={chosen} onChange={() => setPicked(i)} />
                    <span
                      aria-hidden
                      className={`grid size-7 shrink-0 place-items-center rounded-lg border text-sm font-bold transition-colors ${
                        answered && isAnswer
                          ? "border-success bg-success text-white"
                          : chosen
                            ? marked
                              ? "border-[#c0362c] bg-[#c0362c] text-white"
                              : "border-blue bg-blue text-white"
                            : "border-line bg-white text-muted"
                      }`}
                    >
                      {answered && isAnswer ? <Check size={15} /> : answered && chosen && marked ? <X size={15} /> : String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1 pt-0.5 leading-relaxed text-reading">{opt}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}

        {practice.task ? <p className="mt-4 leading-relaxed text-reading">{practice.task}</p> : null}

        {/* Written answers only. A choice needs no second field: asking "why did
            you pick that?" after every question was friction, not learning. */}
        {!hasOptions ? (
          <div className="mt-5">
            <label className="block">
              <span className="field-label text-reading">Your answer</span>
              <textarea
                name="answer"
                rows={6}
                defaultValue={state?.ok ? state.answer : saved}
                disabled={!canSave}
                className="field disabled:bg-mist disabled:text-muted"
                placeholder={canSave ? "As much or as little as you want. You can come back and change it." : "Enrol to write and save your answer."}
              />
            </label>
            {canSave ? (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <button className="btn btn-dark btn-sm" disabled={pending}>
                  {pending ? "Saving…" : answered ? "Save changes" : "Save and see the answer"}
                </button>
                {state?.ok ? (
                  <span className="flex items-center gap-1.5 text-sm text-success">
                    <Check size={16} /> Saved
                  </span>
                ) : null}
                {state && !state.ok ? <span className="text-sm text-reading">{state.message}</span> : null}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">Enrol on the course to save your answers and build your portfolio.</p>
            )}
          </div>
        ) : null}

        {answered && practice.explanation ? (
          <div className={`mt-5 rounded-xl px-4 py-4 ${marked ? (right ? "bg-[#edf7f1]" : "bg-[#fdf5f5]") : "bg-blue-50"}`}>
            <p className="font-display text-sm font-semibold text-reading">
              {marked ? (right ? "Correct." : `Not quite. The answer is ${String.fromCharCode(65 + practice.answerIndex!)}.`) : "The answer"}
            </p>
            <p className="mt-1.5 leading-relaxed text-reading">{practice.explanation}</p>
          </div>
        ) : null}

        {hasOptions && !canSave ? <p className="mt-4 text-sm text-muted">Enrol on the course to keep a record of your answers.</p> : null}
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
      if (/^\d+\.\s/.test(line)) {
        return `<p class="pl-6 -indent-6">${escape(line).replace(/\n/g, "<br />")}</p>`;
      }
      return `<p>${escape(line)}</p>`;
    })
    .join("");
}
