"use client";

import { type FormEvent, useActionState, useEffect, useRef, useState } from "react";
import { saveLessonWorkbook } from "@/app/actions/learning";
import type { LessonWorkbook } from "@/lib/db/schema";
import type { ActionState } from "@/lib/validation";
import { Check, Eye } from "@/components/ui/icons";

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
 * Nothing is saved until the learner presses the button. It used to save a few
 * seconds after they stopped typing, which meant half-finished sentences were
 * written to their portfolio without them asking, and they had no way to try
 * out an answer and change their mind.
 *
 * The button being the only way to save is also the reason for the two guards
 * below: the form says plainly when there is something unsaved, and the
 * browser asks before the tab is closed on it.
 *
 * A save sends only the boxes the learner actually touched, listed in the
 * hidden "changed" field. Without that, a second tab left open from earlier
 * would post its own stale, usually empty boxes over work done since, and
 * wipe it. Saving nothing is the right answer for a tab nobody typed in.
 */
export function WorkbookForm({
  lessonId,
  workbook,
  saved,
  canSave,
  portfolioHref,
}: {
  lessonId: string;
  workbook: LessonWorkbook;
  saved: Record<string, string>;
  canSave: boolean;
  /** Null until the final unit, where the finished portfolio is read. */
  portfolioHref: string | null;
}) {
  const [touched, setTouched] = useState<string[]>([]);
  const dirty = touched.length > 0;

  /*
   * The list of touched boxes is cleared here, inside the action, rather than
   * in an effect watching the result. A save that failed must keep the list,
   * or the next attempt would send nothing and quietly save nothing.
   */
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await saveLessonWorkbook(prev, fd);
    if (result?.ok) setTouched([]);
    return result;
  }, null);
  const formRef = useRef<HTMLFormElement>(null);

  /** Remember which box was typed in, so only that one is written. */
  const noteChange = (e: FormEvent<HTMLFormElement>) => {
    const name = (e.target as HTMLElement & { name?: string }).name ?? "";
    if (!name.startsWith("wb_")) return;
    const key = name.slice(3);
    setTouched((t) => (t.includes(key) ? t : [...t, key]));
  };

  /*
   * Closing the tab on unsaved writing is the one way this can still lose
   * work, so the browser asks first. Wording is the browser's own.
   */
  useEffect(() => {
    if (!dirty || !canSave) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty, canSave]);

  // Ctrl+S and Cmd+S save, since that is what the hands do anyway.
  useEffect(() => {
    if (!canSave) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [canSave]);

  return (
    <section aria-labelledby="workbook-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-6 py-4 sm:px-8">
        <h2 id="workbook-title" className="font-display text-lg text-reading">
          Develop your own inquiry
        </h2>
        {/*
         * The way through to the whole portfolio appears in the final unit
         * and nowhere else. Offering it from every lesson invited a learner
         * to go and look at a document that is mostly empty, which reads as
         * a list of what they have not done yet.
         */}
        {portfolioHref ? (
          <a href={portfolioHref} className="btn btn-ghost btn-sm shrink-0">
            <Eye size={15} /> Review your portfolio
          </a>
        ) : null}
      </div>

      <form ref={formRef} action={action} onInput={noteChange} className="space-y-5 p-6 sm:p-8">
        <input type="hidden" name="lessonId" value={lessonId} />
        {/* Which boxes to write. Empty means this tab changed nothing. */}
        <input type="hidden" name="changed" value={touched.join(",")} />

        {workbook.fields.map((f) => (
          <div key={f.key}>
            <label className="field-label text-reading" htmlFor={`wb_${f.key}`}>
              {f.label}
            </label>
            {f.help ? <p className="mb-1.5 max-w-prose text-sm leading-relaxed text-muted">{f.help}</p> : null}
            {f.kind === "choice" ? (
              <select
                suppressHydrationWarning
                id={`wb_${f.key}`}
                name={`wb_${f.key}`}
                defaultValue={saved[f.key] ?? ""}
                disabled={!canSave}
                // A dropdown does not always fire "input", so listen for the change too.
                onChange={() => setTouched((t) => (t.includes(f.key) ? t : [...t, f.key]))}
                className="field disabled:bg-mist"
              >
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

        {canSave ? (
          <div
            className={`-mx-6 -mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-6 py-5 sm:-mx-8 sm:-mb-8 sm:px-8 ${
              dirty ? "border-[#f0dcae] bg-[#fff8ea]" : "border-line"
            }`}
          >
            <button className={`btn btn-sm ${dirty ? "btn-primary" : "btn-dark"}`} disabled={pending}>
              {pending ? "Saving…" : "Save my workbook"}
            </button>
            {/* One line, and it only ever says one of three true things. */}
            {dirty ? (
              <span className="text-sm font-semibold text-[#6d4b0b]">Not saved yet. Press save to keep this.</span>
            ) : state?.ok ? (
              <span className="flex items-center gap-1.5 text-sm text-success">
                <Check size={16} /> Saved
              </span>
            ) : (
              <span className="text-sm text-muted">Your answers are only kept once you press save.</span>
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
