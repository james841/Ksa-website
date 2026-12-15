"use client";

import { useActionState, useRef, useState } from "react";
import { COUNTRIES, type IntakeField } from "@/lib/learner-intake";
import type { ActionState } from "@/lib/validation";
import { ArrowLeft, ArrowRight, Check } from "@/components/ui/icons";

/*
 * The questions asked before a course opens, as one form in three steps.
 *
 * Nothing is written until the last step. Continue moves on, Back goes behind,
 * and only "Save and start learning" touches the database, so a learner who
 * changes an answer on step one after reaching step three is not fighting a
 * half-saved record.
 *
 * How that works without holding every box in React state: all three steps are
 * in the one form all the time, and the two that are not current are hidden.
 * Hidden fields still post, so the final submit carries everything, and the
 * browser keeps each box's value for us. Hiding with the `hidden` attribute
 * also takes those boxes out of the accessibility tree, so a screen reader
 * walks the step in front of it rather than all twenty-one questions at once.
 */

type Step = { key: string; title: string; blurb: string; fields: IntakeField[]; note?: string };

export function IntakeWizard({
  steps,
  saved,
  hidden,
  action,
  marketing,
}: {
  steps: Step[];
  saved: Record<string, string>;
  /** Carried through the post, such as the course this is for. */
  hidden: Record<string, string>;
  action: (prev: ActionState | null, fd: FormData) => Promise<ActionState>;
  marketing: { label: string; note: string };
}) {
  const [state, submit, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Start on the first step that is not already answered, so a learner who did
  // this on an earlier course walks past the questions they have answered.
  const [step, setStep] = useState(() => {
    const first = steps.findIndex((s) => s.fields.some((f) => f.required && !(saved[f.key] ?? "").trim()));
    return first < 0 ? steps.length - 1 : first;
  });
  const [missing, setMissing] = useState<string[]>([]);

  const last = step === steps.length - 1;
  const current = steps[step];

  /** The required questions on this step that are still blank. */
  function blanks(fields: IntakeField[]) {
    const fd = new FormData(formRef.current ?? undefined);
    return fields.filter((f) => f.required && !String(fd.get(f.key) ?? "").trim());
  }

  function go(to: number) {
    setMissing([]);
    setStep(to);
    topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function onContinue() {
    const blank = blanks(current.fields);
    if (blank.length) {
      setMissing(blank.map((f) => f.label));
      // Put them on the first thing they still have to answer.
      document.getElementById(`in_${blank[0].key}`)?.focus();
      return;
    }
    go(step + 1);
  }

  /*
   * The last step saves, so the earlier steps are checked once more here. A
   * learner can reach it with an earlier answer cleared, and finding that out
   * from the server after a page reload would be a poor way to be told.
   */
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    for (let i = 0; i < steps.length - 1; i++) {
      const blank = blanks(steps[i].fields);
      if (blank.length) {
        e.preventDefault();
        setMissing(blank.map((f) => f.label));
        setStep(i);
        topRef.current?.scrollIntoView({ block: "start" });
        return;
      }
    }
    setMissing([]);
  }

  return (
    <div ref={topRef} className="scroll-mt-6">
      {/* Where they are, and how much is left. */}
      {/* The labels keep their own width and the rules between them take up
          the slack, so a longer step name is never cut in half. */}
      <ol className="flex items-center gap-2 sm:gap-3">
        {steps.map((s, i) => {
          const done = i < step;
          const now = i === step;
          return (
            <li key={s.key} className="contents">
              <span className="flex shrink-0 items-center gap-2">
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors ${
                    done ? "bg-success text-white" : now ? "bg-blue text-white" : "bg-white text-muted ring-1 ring-line"
                  }`}
                >
                  {done ? <Check size={14} /> : i + 1}
                </span>
                <span className={`hidden whitespace-nowrap text-sm sm:block ${now ? "font-semibold text-reading" : "text-muted"}`}>
                  {s.title}
                </span>
              </span>
              {i < steps.length - 1 ? <span className={`h-px min-w-4 flex-1 ${done ? "bg-success" : "bg-line"}`} /> : null}
            </li>
          );
        })}
      </ol>
      {/* On a phone the labels are hidden above, so the current one is said here. */}
      <p className="mt-3 text-sm font-semibold text-reading sm:hidden">
        Step {step + 1} of {steps.length} · {current.title}
      </p>

      <form ref={formRef} action={submit} onSubmit={onSubmit} className="mt-4">
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}

        {steps.map((s, i) => (
          <section key={s.key} hidden={i !== step} className="rounded-3xl bg-white p-6 ring-1 ring-line sm:p-8">
            <h2 className="font-display text-xl text-reading">{s.title}</h2>
            <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-muted">{s.blurb}</p>
            {s.note ? <p className="mt-3 rounded-xl bg-mist px-4 py-3 text-sm leading-relaxed text-muted">{s.note}</p> : null}

            {/* Only shown on the step it belongs to, so it cannot be missed. */}
            {i === step && missing.length ? (
              <p role="alert" className="mt-5 rounded-xl bg-[#fff6e6] px-4 py-3 text-sm leading-relaxed text-[#6d4b0b]">
                {missing.length === 1 ? `${missing[0]} is still blank.` : `Still to answer: ${missing.join(", ")}.`}
              </p>
            ) : null}

            <div className="mt-5 space-y-5">
              {s.fields.map((f) => (
                <Field key={f.key} field={f} value={saved[f.key] ?? ""} />
              ))}

              {/* The marketing choice sits with the last step, apart from the
                  questions above it, and is off unless it is ticked. */}
              {i === steps.length - 1 ? (
                <div className="rounded-xl bg-mist px-4 py-3">
                  <input type="hidden" name="marketingAnswered" value="1" />
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input type="checkbox" name="marketing" className="mt-1 accent-blue" />
                    <span className="text-sm leading-snug text-reading">
                      {marketing.label}
                      <span className="mt-0.5 block text-xs text-muted">{marketing.note}</span>
                    </span>
                  </label>
                </div>
              ) : null}
            </div>
          </section>
        ))}

        {state && !state.ok ? (
          <p role="alert" className="mt-4 rounded-xl bg-[#fff6e6] px-4 py-3 text-sm text-[#6d4b0b]">
            {state.message}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)} className="btn btn-ghost">
              <ArrowLeft size={16} /> Back
            </button>
          ) : null}

          {/*
            * The keys matter more than they look.
            *
            * Without them React sees one <button> in one position and reuses
            * the same DOM node for both, changing its type. Pressing Continue
            * on the second-to-last step then advances the step, React turns
            * that very element into a submit button, and the browser carries
            * out the click's default action on what is now a submit button --
            * so the form posted and the learner was pushed into the course
            * having never seen the last step.
            *
            * Distinct keys force two separate elements, so the one being
            * clicked is never the one that submits. Both types are written out
            * rather than left to default, so neither depends on the other.
            */}
          {last ? (
            <button key="save" type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? "Saving…" : "Save and start learning"}
            </button>
          ) : (
            <button key="continue" type="button" onClick={onContinue} className="btn btn-primary">
              Continue <ArrowRight size={16} />
            </button>
          )}

          <span className="text-sm text-muted">
            {last ? "Nothing is saved until you press save." : `Step ${step + 1} of ${steps.length}`}
          </span>
        </div>
      </form>
    </div>
  );
}

function Field({ field: f, value }: { field: IntakeField; value: string }) {
  const id = `in_${f.key}`;
  const note = f.required ? null : <span className="ml-1.5 font-normal text-muted">(optional)</span>;

  // Ratings read as a row of buttons. Six dropdowns in a column is a form
  // people abandon.
  if (f.kind === "rating") {
    return (
      <fieldset>
        <legend className="field-label text-reading">
          {f.label}
          {note}
        </legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {(f.options ?? []).map((o) => (
            <label
              key={o}
              className="cursor-pointer rounded-full px-3.5 py-1.5 text-sm ring-1 ring-line transition-colors hover:bg-mist has-checked:bg-blue has-checked:text-white has-checked:ring-blue has-checked:hover:bg-blue"
            >
              <input type="radio" name={f.key} value={o} defaultChecked={value === o} className="sr-only" />
              {o}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (f.kind === "multi") {
    const picked = new Set(value.split("; ").filter(Boolean));
    return (
      <fieldset>
        <legend className="field-label text-reading">
          {f.label}
          {note}
        </legend>
        <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
          {(f.options ?? []).map((o) => (
            <label
              key={o}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg px-3 py-2 text-sm ring-1 ring-line transition-colors hover:bg-mist has-checked:bg-blue-50 has-checked:ring-blue has-checked:hover:bg-blue-50"
            >
              <input type="checkbox" name={f.key} value={o} defaultChecked={picked.has(o)} className="mt-0.5 accent-blue" />
              <span className="leading-snug text-reading">{o}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <div>
      <label className="field-label text-reading" htmlFor={id}>
        {f.label}
        {note}
      </label>
      {f.help ? <p className="mb-1.5 max-w-prose text-sm leading-relaxed text-muted">{f.help}</p> : null}

      {f.kind === "select" ? (
        <select id={id} name={f.key} defaultValue={value} className="field">
          <option value="">Choose one…</option>
          {(f.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : f.kind === "country" ? (
        <select id={id} name={f.key} defaultValue={value} className="field">
          <option value="">Choose your country…</option>
          {COUNTRIES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      ) : f.kind === "textarea" ? (
        <textarea id={id} name={f.key} rows={3} defaultValue={value} maxLength={f.maxLength ?? 500} className="field" />
      ) : (
        <input
          id={id}
          name={f.key}
          defaultValue={value}
          maxLength={120}
          className="field"
          /* The institution is typed, never guessed from an email address. */
          placeholder={f.kind === "institution" ? "Your university, or “independent”" : undefined}
        />
      )}
    </div>
  );
}
