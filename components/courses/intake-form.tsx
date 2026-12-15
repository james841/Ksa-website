"use client";

import { useActionState } from "react";
import { COUNTRIES, type IntakeField } from "@/lib/learner-intake";
import type { ActionState } from "@/lib/validation";
import { Check } from "@/components/ui/icons";

/*
 * One step of the questions asked before a course opens.
 *
 * The boxes are drawn from the field list rather than written out, so the
 * client can change a question in one place and have the page, the server and
 * the admin report all follow. Nothing here decides what is asked.
 *
 * Required and optional are said out loud on every field. A learner who is
 * told "optional" answers the ones they want to answer; a learner left to
 * guess either abandons the form or puts something untrue in the box, and a
 * made-up institution is worse than a blank one.
 */
export function IntakeStep({
  fields,
  action,
  saved,
  hidden,
  submitLabel,
  children,
}: {
  fields: IntakeField[];
  action: (prev: ActionState | null, fd: FormData) => Promise<ActionState>;
  saved: Record<string, string>;
  /** Carried through the post, such as which course this is. */
  hidden?: Record<string, string>;
  submitLabel: string;
  /** Anything that belongs inside the form after the questions. */
  children?: React.ReactNode;
}) {
  const [state, submit, pending] = useActionState(action, null);

  return (
    <form action={submit} className="space-y-5">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}

      {fields.map((f) => (
        <Field key={f.key} field={f} value={saved[f.key] ?? ""} />
      ))}

      {children}

      {state && !state.ok ? (
        <p role="alert" className="rounded-xl bg-[#fff6e6] px-4 py-3 text-sm text-[#6d4b0b]">
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {state?.ok ? (
          <span className="flex items-center gap-1.5 text-sm text-success">
            <Check size={16} /> Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}

function Field({ field: f, value }: { field: IntakeField; value: string }) {
  const id = `in_${f.key}`;
  const note = f.required ? null : <span className="ml-1.5 font-normal text-muted">(optional)</span>;

  // A rating reads as a row of buttons, not a dropdown: six of these in a
  // column of selects is a form nobody finishes.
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
              className="cursor-pointer rounded-full px-3.5 py-1.5 text-sm ring-1 ring-line transition-colors has-checked:bg-blue has-checked:text-white has-checked:ring-blue hover:bg-mist has-checked:hover:bg-blue"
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
            <label key={o} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-3 py-2 text-sm ring-1 ring-line has-checked:bg-blue-50 has-checked:ring-blue">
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
          /* The institution box is typed, never guessed from an email address. */
          placeholder={f.kind === "institution" ? "Your university, or “independent”" : undefined}
        />
      )}
    </div>
  );
}
