"use client";

import { useActionState, useState } from "react";
import { saveClinicCase } from "@/app/actions/learning";
import type { LessonClinic } from "@/lib/db/schema";
import { Check } from "@/components/ui/icons";

/*
 * The Topic Refinement Clinic (U07L01).
 *
 * The course author's sequence is Patient, Diagnosis, Supervisor comment,
 * Treatment, Recovery, Clinical lesson, and the order matters: the analysis
 * stays shut until the learner has either attempted the case or said plainly
 * that they want the worked example. Reading the recovered title first turns
 * the exercise into copying.
 *
 * Nothing here is marked right or wrong. The author is explicit that a
 * recovered title is one possible refinement, not the correct answer, so the
 * clinic records engagement and leaves judgement to the learner.
 */
const FIELDS = [
  { key: "uncertainty", label: "Main uncertainty or weakness", rows: 2 },
  { key: "boundary", label: "A boundary to decide", rows: 2 },
  { key: "revision", label: "Your revised question or title", rows: 3 },
] as const;

export function ClinicBox({
  lessonId,
  clinic,
  saved,
  canSave,
}: {
  lessonId: string;
  clinic: LessonClinic;
  saved: Record<string, string>;
  canSave: boolean;
}) {
  const ready = clinic.cases.filter((c) => c.patient.trim());
  const [route, setRoute] = useState(saved["clinic.route"] || clinic.routes[0]?.code || "");

  if (!ready.length) {
    return (
      <section className="mt-5 rounded-3xl bg-white p-6 ring-1 ring-line sm:p-8">
        <h2 className="font-display text-lg text-reading">Topic refinement clinic</h2>
        <p className="mt-2 leading-relaxed text-muted">
          The worked analyses are loaded, but the starting topic for each case has not been added yet. Until it is, work from the case handouts and record your
          attempts in the workbook below.
        </p>
      </section>
    );
  }

  const mine = ready.filter((c) => c.route === route);
  const transfer = ready.filter((c) => c.route !== route);

  return (
    <section aria-labelledby="clinic-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
      <div className="border-b border-line px-6 py-4 sm:px-8">
        <h2 id="clinic-title" className="font-display text-lg text-reading">
          Topic refinement clinic
        </h2>
        <p className="mt-0.5 text-sm text-muted">Three cases in your own route, then one from another.</p>
      </div>

      <div className="p-6 sm:p-8">
        <p className="field-label text-reading">Your clinic route</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {clinic.routes.map((r) => (
            <button
              key={r.code}
              type="button"
              onClick={() => setRoute(r.code)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                route === r.code ? "border-blue bg-blue text-white" : "border-line text-reading hover:border-blue/50 hover:bg-blue-50/50"
              }`}
            >
              {r.name}
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-4">
          {mine.map((c, i) => (
            <Case key={c.id} n={i + 1} c={c} lessonId={lessonId} saved={saved} canSave={canSave} />
          ))}
        </div>

        {transfer.length ? (
          <div className="mt-8 border-t border-line pt-6">
            <p className="font-display text-reading">Transfer case</p>
            <p className="mt-0.5 text-sm text-muted">One case from a route that is not your own. Carrying the reasoning across is the point of it.</p>
            <div className="mt-4 space-y-4">
              {transfer.slice(0, 1).map((c) => (
                <Case key={c.id} n={4} c={c} lessonId={lessonId} saved={saved} canSave={canSave} transfer />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Case({
  n,
  c,
  lessonId,
  saved,
  canSave,
  transfer,
}: {
  n: number;
  c: LessonClinic["cases"][number];
  lessonId: string;
  saved: Record<string, string>;
  canSave: boolean;
  transfer?: boolean;
}) {
  const key = (f: string) => `clinic.${c.id}.${f}`;
  const already = saved[key("mode")] || "";
  const [mode, setMode] = useState(already);
  const [state, action, pending] = useActionState(saveClinicCase, null);
  const open = Boolean(mode || state?.ok);

  return (
    <article className="overflow-hidden rounded-2xl border border-line">
      <div className="flex items-start gap-3 border-b border-line bg-mist px-5 py-3.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs font-semibold text-muted">
            {c.id}
            {transfer ? " · transfer" : ""}
          </p>
          <p className="mt-0.5 leading-relaxed text-reading">{c.patient}</p>
        </div>
      </div>

      <form action={action} className="space-y-4 px-5 py-5">
        <input type="hidden" name="lessonId" value={lessonId} />
        <input type="hidden" name="caseId" value={c.id} />
        <input type="hidden" name="mode" value={mode || "attempt"} />

        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="field-label text-reading">{f.label}</span>
            <textarea
              name={f.key}
              rows={f.rows}
              defaultValue={saved[key(f.key)] ?? ""}
              disabled={!canSave}
              className="field disabled:bg-mist disabled:text-muted"
            />
          </label>
        ))}

        {canSave && !open ? (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-dark btn-sm" disabled={pending} onClick={() => setMode("attempt")}>
              {pending ? "Saving…" : "Reveal worked analysis"}
            </button>
            {/* Offered openly, and recorded as what it is. */}
            <button type="submit" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setMode("worked_example")}>
              Show the worked example instead
            </button>
          </div>
        ) : null}
        {canSave && open ? (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-ghost btn-sm" disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </button>
            {state?.ok ? (
              <span className="flex items-center gap-1.5 text-sm text-success">
                <Check size={15} /> Saved
              </span>
            ) : null}
          </div>
        ) : null}
        {!canSave ? <p className="text-sm text-muted">Enrol on the course to work through the clinic.</p> : null}
      </form>

      {open ? (
        <div className="border-t border-line bg-mist/50 px-5 py-5">
          {mode === "worked_example" ? (
            <p className="mb-3 inline-block rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-muted ring-1 ring-line">Recorded as: worked example shown</p>
          ) : null}
          <dl className="space-y-3">
            <Row term="Diagnosis" value={c.diagnosis} />
            <Row term="Supervisor comment" value={c.supervisorComment} />
            <Row term="Treatment" value={c.treatment} />
            <Row term="Recovery" value={c.recovery} highlight />
            <Row term="Clinical lesson" value={c.clinicalLesson} />
          </dl>
          <p className="mt-4 text-sm leading-relaxed text-muted">{c.reflectionPrompt}</p>
          <form action={action} className="mt-3">
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="caseId" value={c.id} />
            <input type="hidden" name="mode" value={mode || "attempt"} />
            {FIELDS.map((f) => (
              <input key={f.key} type="hidden" name={f.key} value={saved[key(f.key)] ?? ""} />
            ))}
            <label className="block">
              <span className="field-label text-reading">What you would carry to your own topic</span>
              <textarea name="comparison" rows={3} defaultValue={saved[key("comparison")] ?? ""} disabled={!canSave} className="field disabled:bg-mist" />
            </label>
            {canSave ? (
              <button className="btn btn-dark btn-sm mt-3" disabled={pending}>
                Save my comparison
              </button>
            ) : null}
          </form>
        </div>
      ) : null}
    </article>
  );
}

function Row({ term, value, highlight }: { term: string; value: string; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-xl bg-[#edf7f1] px-4 py-3" : ""}>
      <dt className="text-xs font-bold uppercase tracking-[0.1em] text-muted">{term}</dt>
      <dd className="mt-0.5 leading-relaxed text-reading">{value}</dd>
    </div>
  );
}
