"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveLessonWorkbook } from "@/app/actions/learning";
import type { LessonWorkbook } from "@/lib/db/schema";
import { Check, Download } from "@/components/ui/icons";

/*
 * "Develop your own inquiry": the learner's workbook for this lesson.
 *
 * The client writes these as Word documents, one per unit, with a labelled
 * field and a "[Type your response here]" slot under each. Handing a learner a
 * blank file to download, fill in and keep track of is how work gets lost, so
 * the same fields are here on the page instead. What they type is saved to
 * their account, follows them to any device, and is what the finished Word
 * document is built from when they download it.
 *
 * It saves on its own a few seconds after they stop typing, because a long
 * answer lost to a closed tab is the one thing that would stop them trusting it.
 */
const AUTOSAVE_AFTER_MS = 4000;

export function WorkbookForm({
  lessonId,
  workbook,
  saved,
  canSave,
  downloadHref,
  portfolioHref,
}: {
  lessonId: string;
  workbook: LessonWorkbook;
  saved: Record<string, string>;
  canSave: boolean;
  downloadHref: string;
  portfolioHref: string;
}) {
  const [state, action, pending] = useActionState(saveLessonWorkbook, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);

  // Save a few seconds after the last keystroke, not on every one.
  useEffect(() => {
    if (!dirty || !canSave) return;
    const t = setTimeout(() => {
      formRef.current?.requestSubmit();
      setDirty(false);
    }, AUTOSAVE_AFTER_MS);
    return () => clearTimeout(t);
  }, [dirty, canSave]);

  return (
    <section aria-labelledby="workbook-title" className="mt-6 overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-mist px-5 py-4 sm:px-6">
        <div>
          <h2 id="workbook-title" className="font-display text-lg text-ink">
            Develop your own inquiry
          </h2>
          {workbook.intro ? <p className="mt-0.5 max-w-prose text-sm leading-relaxed text-muted">{workbook.intro}</p> : null}
        </div>
        <div className="flex shrink-0 gap-2">
          <a href={downloadHref} className="btn btn-ghost btn-sm">
            <Download size={15} /> This lesson
          </a>
          <a href={portfolioHref} className="btn btn-ghost btn-sm">
            Whole portfolio
          </a>
        </div>
      </div>

      <form ref={formRef} action={action} onInput={() => setDirty(true)} className="space-y-5 px-5 py-6 sm:px-6">
        <input type="hidden" name="lessonId" value={lessonId} />

        {workbook.fields.map((f) => (
          <div key={f.key}>
            <label className="field-label" htmlFor={`wb_${f.key}`}>
              {f.label}
            </label>
            {f.help ? <p className="mb-1.5 max-w-prose text-sm leading-relaxed text-muted">{f.help}</p> : null}
            {f.kind === "choice" ? (
              <select suppressHydrationWarning id={`wb_${f.key}`} name={`wb_${f.key}`} defaultValue={saved[f.key] ?? ""} disabled={!canSave} className="field disabled:bg-mist">
                <option value="">Choose one…</option>
                {(f.choices ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <textarea
                suppressHydrationWarning
                id={`wb_${f.key}`}
                name={`wb_${f.key}`}
                rows={f.kind === "records" ? 7 : 3}
                defaultValue={saved[f.key] ?? ""}
                disabled={!canSave}
                className="field disabled:bg-mist disabled:text-muted"
                placeholder={f.kind === "records" ? "One entry per line or per paragraph." : undefined}
              />
            )}
          </div>
        ))}

        {/* The author's own "I can…" line, which is the point of the lesson. */}
        {workbook.review ? (
          <p className="rounded-xl bg-blue-50 px-4 py-3 leading-relaxed text-ink">
            <span className="mr-2 font-semibold text-blue">Check yourself</span>
            {workbook.review}
          </p>
        ) : null}

        {canSave ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-5">
            <button className="btn btn-dark btn-sm" disabled={pending}>
              {pending ? "Saving…" : "Save my workbook"}
            </button>
            {state?.ok && !dirty ? (
              <span className="flex items-center gap-1.5 text-sm text-success">
                <Check size={16} /> Saved
              </span>
            ) : (
              <span className="text-sm text-muted">{dirty ? "Saving in a moment…" : "Saves on its own as you write."}</span>
            )}
            {state && !state.ok ? <span className="text-sm text-ink">{state.message}</span> : null}
          </div>
        ) : (
          <p className="border-t border-line pt-5 text-sm text-muted">Enrol on the course to fill in and keep your workbook.</p>
        )}
      </form>
    </section>
  );
}
