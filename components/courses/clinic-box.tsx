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
/* Used only if a clinic arrives without the author's own field labels. */
const FALLBACK_ATTEMPT = [
  { key: "uncertainty", label: "What is the main uncertainty or weakness?", rows: 2 },
  { key: "boundary", label: "Which boundary must be decided?", rows: 2 },
  { key: "revision", label: "Propose a revised research question or title.", rows: 3 },
  { key: "reason", label: "Why does your revision improve the inquiry?", rows: 2 },
];
const FALLBACK_REFLECTION = [
  { key: "comparison", label: "Compare your reasoning with the worked analysis.", rows: 3 },
  { key: "transfer", label: "What lesson applies to your own topic? Name a decision or next action.", rows: 3 },
];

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
  const attemptFields = clinic.attemptFields?.length ? clinic.attemptFields : FALLBACK_ATTEMPT;
  const reflectionFields = clinic.reflectionFields?.length ? clinic.reflectionFields : FALLBACK_REFLECTION;
  const [route, setRoute] = useState(saved["clinic.route"] || clinic.routes[0]?.code || "");

  if (!ready.length) {
    return (
      <section aria-labelledby="clinic-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
        <Header />
        <div className="px-6 py-6 sm:px-8">
          <div className="rounded-2xl border border-line bg-mist px-5 py-4">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-blue">
              <Cap /> The situation
            </p>
            <p className="leading-relaxed text-reading">
              The clinic holds cases across Education, Business, Health Sciences, Social Sciences, Humanities and STEM.
              For each one you read the starting topic, find the main uncertainty, choose a boundary and propose a
              revision, before the worked analysis opens.
            </p>
          </div>
          <div className="mt-5 rounded-2xl bg-blue-50 p-5">
            <p className="font-display font-bold text-reading">The cases are not loaded yet</p>
            <p className="mt-2 leading-relaxed text-reading">
              The worked analyses are in place, but the starting topic for each case is still to come from the course
              author's handouts. Until then, work from the handouts themselves and record each case in the workbook
              below.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const mine = ready.filter((c) => c.route === route);
  const transfer = ready.filter((c) => c.route !== route);
  // Four cases make the lesson: three in the chosen route and one from another.
  const worked = Math.min(ready.filter((c) => saved[`clinic.${c.id}.mode`]).length, 4);

  return (
    <section aria-labelledby="clinic-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
      <Header done={worked} total={4} />

      <div className="p-6 sm:p-8">
        <div className="rounded-2xl border border-line bg-mist px-5 py-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-blue">
            <Cap /> The situation
          </p>
          <p className="leading-relaxed text-reading">
            Each case is somebody else's starting topic. Read it, find the main uncertainty, choose a boundary and
            propose a revision. The worked analysis stays shut until you have tried, or have said you want to see it.
          </p>
        </div>

        <p className="field-label mt-6 text-reading">Your clinic route</p>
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
            <Case key={c.id} n={i + 1} c={c} lessonId={lessonId} route={route} saved={saved} canSave={canSave} attemptFields={attemptFields} reflectionFields={reflectionFields} />
          ))}
        </div>

        {transfer.length ? (
          <div className="mt-8 border-t border-line pt-6">
            <p className="font-display text-reading">Transfer case</p>
            <p className="mt-0.5 text-sm text-muted">One case from a route that is not your own. Carrying the reasoning across is the point of it.</p>
            <div className="mt-4 space-y-4">
              {transfer.slice(0, 1).map((c) => (
                <Case key={c.id} n={4} c={c} lessonId={lessonId} route={route} saved={saved} canSave={canSave} attemptFields={attemptFields} reflectionFields={reflectionFields} transfer />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The same header every pause-and-practise has: the eyebrow, the title, what
 * the activity is, and how far through it you are.
 */
function Header({ done, total }: { done?: number; total?: number }) {
  const pct = total ? Math.round(((done ?? 0) / total) * 100) : 0;
  return (
    <div className="border-b border-line px-6 py-5 sm:px-8">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">Pause and practise</p>
      <h2 id="clinic-title" className="mt-1.5 font-display text-xl leading-snug text-reading">
        The topic refinement clinic
      </h2>
      <p className="mt-2 max-w-prose leading-relaxed text-muted">
        Three cases in your own route, then one from another. Diagnose each before the analysis opens.
      </p>
      {total ? (
        <>
          <div className="mt-5 flex items-baseline justify-between gap-4 text-xs">
            <span className="font-semibold text-reading">
              {done === total ? "Completed" : `Case ${Math.min((done ?? 0) + 1, total)} of ${total}`}
            </span>
            <span className="text-muted">{pct}% completed</span>
          </div>
          <ol className="mt-2 flex gap-2">
            {Array.from({ length: total }, (_, i) => (
              <li key={i} className="min-w-0 flex-1">
                <div className={`h-1 rounded-full ${i < (done ?? 0) ? "bg-blue" : "bg-mist-200"}`} />
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}

/** A mortarboard, matching the eyebrow on every other situation card. */
function Cap({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M22 9 12 5 2 9l10 4 10-4Z" />
      <path d="M6 11v5c0 1.1 2.7 2 6 2s6-.9 6-2v-5" />
    </svg>
  );
}

type Field = { key: string; label: string; rows?: number };

function Case({
  n,
  c,
  lessonId,
  route,
  saved,
  canSave,
  attemptFields,
  reflectionFields,
  transfer,
}: {
  n: number;
  c: LessonClinic["cases"][number];
  lessonId: string;
  /** The route the learner is working, saved with the case so it survives. */
  route: string;
  saved: Record<string, string>;
  canSave: boolean;
  attemptFields: Field[];
  reflectionFields: Field[];
  transfer?: boolean;
}) {
  const key = (f: string) => `clinic.${c.id}.${f}`;
  const already = saved[key("mode")] || "";
  const [mode, setMode] = useState(already);
  const [state, action, pending] = useActionState(saveClinicCase, null);
  const open = Boolean(mode || state?.ok);

  /*
   * The analysis opens on a real attempt or on an explicit request to see the
   * example, never by default. So the attempt route needs all four answers
   * before it unlocks, and the other route is a button that says what it is.
   */
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(attemptFields.map((f) => [f.key, saved[key(f.key)] ?? ""])),
  );
  const attempted = attemptFields.every((f) => (draft[f.key] ?? "").trim());

  return (
    <article className="overflow-hidden rounded-2xl border border-line">
      <div className="flex items-start gap-3 border-b border-line bg-mist px-5 py-3.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue text-xs font-bold text-white">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs font-semibold text-muted">
            {c.id}
            {transfer ? " · transfer" : ""}
          </p>
          <p className="mt-0.5 font-semibold leading-relaxed text-reading">{c.patient}</p>
          {c.context ? <p className="mt-1 leading-relaxed text-muted">{c.context}</p> : null}
        </div>
      </div>

      <form action={action} className="space-y-4 px-5 py-5">
        <input type="hidden" name="lessonId" value={lessonId} />
        <input type="hidden" name="caseId" value={c.id} />
        <input type="hidden" name="mode" value={mode || "attempt"} />
        <input type="hidden" name="route" value={route} />

        {attemptFields.map((f) => (
          <label key={f.key} className="block">
            <span className="field-label text-reading">{f.label}</span>
            <textarea
              name={f.key}
              rows={f.rows ?? 2}
              value={draft[f.key] ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
              disabled={!canSave}
              className="field disabled:bg-mist disabled:text-muted"
            />
          </label>
        ))}

        {canSave && !open ? (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-dark btn-sm disabled:opacity-40" disabled={pending || !attempted} onClick={() => setMode("attempt")}>
              {pending ? "Saving…" : "Reveal worked analysis"}
            </button>
            {!attempted ? <span className="text-sm text-muted">Answer all four to open the analysis.</span> : null}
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
            {c.verification ? <Row term="Still to be checked" value={c.verification} /> : null}
          </dl>
          <form action={action} className="mt-4 space-y-4 border-t border-line pt-4">
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="caseId" value={c.id} />
            <input type="hidden" name="mode" value={mode || "attempt"} />
            <input type="hidden" name="route" value={route} />
            {attemptFields.map((f) => (
              <input key={f.key} type="hidden" name={f.key} value={draft[f.key] ?? ""} />
            ))}
            {reflectionFields.map((f) => (
              <label key={f.key} className="block">
                <span className="field-label text-reading">{f.label}</span>
                <textarea
                  name={f.key}
                  rows={f.rows ?? 3}
                  defaultValue={saved[key(f.key)] ?? ""}
                  disabled={!canSave}
                  className="field disabled:bg-mist"
                />
              </label>
            ))}
            {canSave ? (
              <button className="btn btn-dark btn-sm" disabled={pending}>
                {pending ? "Saving…" : "Save my reflection"}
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
