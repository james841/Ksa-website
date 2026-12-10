"use client";

import { useEffect, useRef, useState } from "react";
import type { PracticeActivity as Activity, PracticeEvidenceCard, PracticeStage } from "@/lib/db/schema";
import { saveActivityProgress } from "@/app/actions/learning";
import { ArrowRight, Check, X } from "@/components/ui/icons";

/*
 * A staged practice activity: one situation at a time, answered before the next
 * appears, ending on a short summary.
 *
 * Nothing is scored and nothing is locked. A learner who picks the other answer
 * sees why, then sees the better one, and moves on. The point is the thinking,
 * not a mark, so there is no total and no way to fail.
 *
 * Progress is saved as each stage is checked, so closing the tab halfway
 * through does not throw the work away.
 */
export function PracticeActivityBox({
  lessonId,
  activity,
  saved,
  canSave,
}: {
  lessonId: string;
  activity: Activity;
  saved: Record<string, string>;
  canSave: boolean;
}) {
  const total = activity.stages.length;
  const restore = () => {
    const picks: number[][] = [];
    for (let i = 0; i < total; i++) {
      const raw = saved[`activity.${i}`];
      if (!raw) break;
      try {
        const parsed = JSON.parse(raw) as number[];
        picks.push(Array.isArray(parsed) ? parsed : []);
      } catch {
        break;
      }
    }
    return picks;
  };

  const done = restore();
  const first = Math.min(done.length, total);
  /** What they already wrote on a given stage, so returning shows it back. */
  const writtenFor = (i: number) =>
    Object.fromEntries(
      (activity.stages[i]?.write ?? []).map((f) => [f.key, saved[`activity.${i}.${f.key}`] ?? ""]),
    );

  const [step, setStep] = useState(first);
  const [chosen, setChosen] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const [written, setWritten] = useState<Record<string, string>>(() => writtenFor(first));
  const feedbackRef = useRef<HTMLDivElement>(null);

  const stage: PracticeStage | undefined = activity.stages[step];
  const finished = step >= total;

  // Moving the focus to the feedback is what makes this usable without a mouse,
  // and it stops a screen reader announcing nothing after "Check my thinking".
  useEffect(() => {
    if (checked) feedbackRef.current?.focus();
  }, [checked]);

  const toggle = (i: number) => {
    if (checked) return;
    setChosen((prev) => (stage?.multiple ? (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i].sort((a, b) => a - b)) : [i]));
  };

  const check = () => {
    setChecked(true);
    if (canSave) void saveActivityProgress({ lessonId, step, chosen, written });
  };

  const next = () => {
    const to = step + 1;
    setStep(to);
    setChosen([]);
    setWritten(writtenFor(to));
    setChecked(false);
  };

  const restart = () => {
    setStep(0);
    setChosen([]);
    setWritten(writtenFor(0));
    setChecked(false);
  };

  return (
    <section aria-labelledby="activity-title" className="mt-5 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
      <div className="border-b border-line px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">Pause and practise</p>
          {activity.minutes ? <p className="text-xs text-muted">{activity.minutes}</p> : null}
        </div>
        <h2 id="activity-title" className="mt-1.5 font-display text-xl leading-snug text-reading">
          {activity.title}
        </h2>
        {activity.intro ? <p className="mt-2 max-w-prose leading-relaxed text-muted">{activity.intro}</p> : null}

        {/* Where you are and how far through, above the bar rather than buried
            in the question below it. A single-stage activity has no progress
            worth reporting until it is finished, so it says nothing. */}
        {total > 1 || finished ? (
          <div className="mt-5 flex items-baseline justify-between gap-4 text-xs">
            <span className="font-semibold text-reading">
              {finished ? "Completed" : `${activity.stageWord ?? "Test"} ${step + 1} of ${total}`}
            </span>
            <span className="text-muted">{Math.round((Math.min(step, total) / total) * 100)}% completed</span>
          </div>
        ) : null}
        {total > 1 ? <Steps stages={activity.stages} step={step} /> : null}
      </div>

      {finished ? (
        <Completion activity={activity} onRestart={restart} />
      ) : stage ? (
        <div className="px-6 py-6 sm:px-8">
          {stage.title ? <h3 className="font-display text-lg text-reading">{stage.title}</h3> : null}

          {stage.scenario ? (
            <div className={`rounded-2xl border border-line bg-mist px-5 py-4 ${stage.title ? "mt-3" : ""}`}>
              {stage.scenarioLabel ? (
                <p className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
                  <Cap size={14} /> {stage.scenarioLabel}
                </p>
              ) : null}
              {/* pre-line so a situation written as two lines, such as two
                  titles to compare, stays two lines. */}
              <p className="whitespace-pre-line leading-relaxed text-reading">{stage.scenario}</p>
            </div>
          ) : null}

          {stage.cards?.length ? <Evidence cards={stage.cards} note={stage.cardsNote} /> : null}

          {stage.write?.length ? (
            <div className={stage.title || stage.scenario || stage.cards?.length ? "mt-5" : ""}>
              <p className="font-semibold text-reading">{stage.question}</p>
              {stage.hint ? <p className="mt-1 text-sm text-muted">{stage.hint}</p> : null}
              <Writing
                fields={stage.write}
                values={written}
                onChange={(k, v) => setWritten((prev) => ({ ...prev, [k]: v }))}
                locked={checked}
              />
            </div>
          ) : (
          <fieldset className={stage.title || stage.scenario || stage.cards?.length ? "mt-5" : ""}>
            <legend className="font-semibold text-reading">{stage.question}</legend>
            {stage.hint ? <p className="mt-1 text-sm text-muted">{stage.hint}</p> : null}

            <ul className="mt-3 space-y-2.5">
              {stage.options.map((opt, i) => {
                const picked = chosen.includes(i);
                // On an open stage no answer is the preferred one, so the
                // choice stays marked in blue rather than turning green or red.
                const preferred = !stage.open && Boolean(opt.correct);
                const tone = !checked || (checked && stage.open)
                  ? picked
                    ? "border-blue bg-blue-50 ring-1 ring-blue"
                    : checked
                      ? "border-line opacity-55"
                      : "border-line bg-white hover:border-blue/45 hover:bg-blue-50/40"
                  : preferred
                    ? "border-success bg-[#edf7f1]"
                    : picked
                      ? "border-[#e0b4b4] bg-[#fdf5f5]"
                      : "border-line opacity-55";
                return (
                  <li key={i}>
                    <label
                      className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue ${tone}`}
                    >
                      <input
                        type={stage.multiple ? "checkbox" : "radio"}
                        name={`stage-${step}`}
                        className="sr-only"
                        checked={picked}
                        disabled={checked}
                        onChange={() => toggle(i)}
                      />
                      <span
                        aria-hidden
                        className={`mt-px grid size-6 shrink-0 place-items-center border text-xs font-bold transition-colors ${
                          stage.multiple ? "rounded-md" : "rounded-full"
                        } ${
                          checked && preferred
                            ? "border-success bg-success text-white"
                            : checked && picked && !stage.open
                              ? "border-[#c0362c] bg-[#c0362c] text-white"
                              : picked
                                ? "border-blue bg-blue text-white"
                                : "border-line bg-white"
                        }`}
                      >
                        {checked && preferred ? <Check size={13} /> : checked && picked && !stage.open ? <X size={13} /> : picked ? <Check size={13} /> : null}
                      </span>
                      <span className="flex-1 leading-relaxed text-reading">{opt.text}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          )}

          {!checked ? (
            <button
              type="button"
              onClick={check}
              disabled={stage.write?.length ? !stage.write.every((f) => (written[f.key] ?? "").trim()) : chosen.length === 0}
              className="btn btn-dark mt-5 disabled:opacity-40"
            >
              {activity.checkLabel ?? "Check my thinking"}
            </button>
          ) : (
            <Feedback ref={feedbackRef} activity={activity} stage={stage} chosen={chosen} onNext={next} last={step === total - 1} />
          )}
        </div>
      ) : null}
    </section>
  );
}

/**
 * The boxes for a stage answered in writing.
 *
 * They lock once the learner commits, rather than disappearing, so their own
 * words stay on screen next to the model response they are comparing against.
 */
function Writing({
  fields,
  values,
  onChange,
  locked,
}: {
  fields: NonNullable<PracticeStage["write"]>;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  locked: boolean;
}) {
  return (
    <div className="mt-3 space-y-4">
      {fields.map((f) => (
        <div key={f.key}>
          <label className="field-label text-reading" htmlFor={`write-${f.key}`}>
            {f.label}
          </label>
          {f.help ? <p className="mb-1.5 max-w-prose text-sm leading-relaxed text-muted">{f.help}</p> : null}
          <textarea
            id={`write-${f.key}`}
            rows={f.rows ?? 2}
            value={values[f.key] ?? ""}
            onChange={(e) => onChange(f.key, e.target.value)}
            disabled={locked}
            className="field disabled:bg-mist disabled:text-reading"
          />
        </div>
      ))}
    </div>
  );
}

/** A mortarboard, for the "research situation" eyebrow. */
function Cap({ size = 14 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 9 12 5 2 9l10 4 10-4Z" />
      <path d="M6 11v5c0 1 2.5 2.5 6 2.5s6-1.5 6-2.5v-5" />
    </svg>
  );
}

/*
 * The evidence a learner reads before deciding.
 *
 * Each card carries what it looked at, what it found, and what it does not
 * show. The last of those is given its own line in a different colour,
 * because noticing the boundary is the whole exercise: the question is not
 * what these cards prove, it is what they leave unanswered.
 */
function Evidence({ cards, note }: { cards: PracticeEvidenceCard[]; note?: string }) {
  return (
    <div className="mt-5">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted">
        The evidence · {cards.length} cards
      </p>
      {note ? <p className="mt-1 text-sm leading-relaxed text-muted">{note}</p> : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {cards.map((c) => (
          <li key={c.id} className="rounded-2xl border border-line bg-mist/60 p-4">
            <p className="flex items-baseline gap-2">
              <span className="rounded bg-white px-1.5 py-0.5 text-[0.65rem] font-bold tabular-nums text-blue ring-1 ring-line">
                {c.id}
              </span>
              <span className="font-semibold text-reading">{c.title}</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{c.approach}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-reading">{c.finding}</p>
            <p className="mt-2 border-t border-line pt-2 text-sm leading-relaxed text-[#7a5a12]">
              <span className="font-semibold">What it does not show: </span>
              {c.boundary}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/*
 * The progress indicator across the top. Past six stages the labels are
 * dropped: eight truncated words in a row say less than eight plain segments,
 * and on a phone there is no room for them at all.
 */
function Steps({ stages, step }: { stages: PracticeStage[]; step: number }) {
  const labelled = stages.length <= 6;
  return (
    <ol className={`flex gap-2 ${labelled ? "mt-2" : "mt-2.5"}`}>
      {stages.map((s, i) => {
        const state = i < step ? "done" : i === step ? "now" : "todo";
        return (
          <li key={i} className="min-w-0 flex-1">
            <div className={`h-1 rounded-full ${state === "todo" ? "bg-mist-200" : "bg-blue"}`} />
            {/* On a phone the labels truncate to three letters and say
                nothing, so below sm only the segments show. */}
            {labelled ? (
              <p className={`mt-1.5 hidden truncate text-xs sm:block ${state === "now" ? "font-bold text-blue" : state === "done" ? "text-muted" : "text-muted/70"}`}>{s.label}</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * What to say about the answer.
 *
 * A preferred answer gets its own feedback. Any other answer gets its feedback
 * first and then the preferred one underneath, so the learner reads why theirs
 * fell short before reading what works better.
 */
function Feedback({
  ref,
  activity,
  stage,
  chosen,
  onNext,
  last,
}: {
  ref: React.Ref<HTMLDivElement>;
  activity: Activity;
  stage: PracticeStage;
  chosen: number[];
  onNext: () => void;
  last: boolean;
}) {
  /*
   * A written stage has nothing to mark. It shows the model response beside
   * what the learner wrote, says plainly that it is one way of answering, and
   * leaves the judgement with them.
   */
  if (stage.write?.length) {
    return (
      <div ref={ref} tabIndex={-1} className="mt-5 scroll-mt-24 focus:outline-none">
        <div className="rounded-2xl bg-blue-50 p-5">
          <p className="font-display font-bold text-reading">{activity.modelHeading ?? "One way of answering it"}</p>
          {stage.model ? <p className="mt-2 whitespace-pre-line leading-relaxed text-reading">{stage.model}</p> : null}
          {stage.explanation ? <p className="mt-3 text-sm leading-relaxed text-muted">{stage.explanation}</p> : null}
          <p className="mt-4 border-t border-black/10 pt-3 text-sm text-muted">
            Nothing here is marked. Compare the reasoning rather than the wording.
          </p>
        </div>
        <button type="button" onClick={onNext} className="btn btn-primary mt-4">
          {last ? (activity.finishLabel ?? "See the key takeaway") : (activity.continueLabel ?? "Continue")}
          <ArrowRight size={17} />
        </button>
      </div>
    );
  }

  const preferred = stage.open ? [] : stage.options.map((o, i) => (o.correct ? i : -1)).filter((i) => i >= 0);
  /*
   * Three ways a stage can be judged. An open stage judges nothing. A stage
   * where several answers each stand on their own is sound if every pick is
   * one of them. Otherwise the chosen set has to be the preferred set.
   */
  const sound = stage.open
    ? false
    : stage.anyCorrect
      ? chosen.length > 0 && chosen.every((i) => stage.options[i]?.correct)
      : preferred.length > 0 && preferred.length === chosen.length && preferred.every((i) => chosen.includes(i));
  const mine = chosen.map((i) => stage.options[i]?.feedback).filter(Boolean) as string[];
  const better = sound ? [] : preferred.filter((i) => !chosen.includes(i)).map((i) => stage.options[i]?.feedback).filter(Boolean) as string[];

  return (
    <div ref={ref} tabIndex={-1} className="mt-5 scroll-mt-24 focus:outline-none">
      <div className={`rounded-2xl p-5 ${sound ? "bg-[#edf7f1]" : "bg-blue-50"}`}>
        <p className="font-display font-bold text-reading">
          {stage.open ? (activity.openHeading ?? "Your reasoning") : sound ? activity.correctHeading : activity.otherHeading}
        </p>
        {mine.length ? (
          <div className="mt-2 space-y-2">
            {mine.map((t, i) => (
              <p key={i} className="leading-relaxed text-reading">
                {t}
              </p>
            ))}
          </div>
        ) : null}

        {better.length ? (
          <div className="mt-4 border-t border-black/10 pt-3">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted">{activity.strongerHeading ?? "A stronger approach"}</p>
            {better.map((t, i) => (
              <p key={i} className="mt-1 leading-relaxed text-reading">
                {t}
              </p>
            ))}
          </div>
        ) : null}

        {/* For a pick-many stage the preferred set is named outright, because
            "two of these three" is not obvious from the colours alone. */}
        {!sound && !better.length && preferred.length ? (
          <div className="mt-4 border-t border-black/10 pt-3">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted">{activity.strongerHeading ?? "A stronger approach"}</p>
            <p className="mt-1 leading-relaxed text-reading">{preferred.map((i) => stage.options[i]?.text).join(", ")}.</p>
          </div>
        ) : null}

        {stage.explanation ? <p className="mt-3 text-sm leading-relaxed text-muted">{stage.explanation}</p> : null}
      </div>

      <button type="button" onClick={onNext} className="btn btn-primary mt-4">
        {last ? (activity.finishLabel ?? "See the key takeaway") : (activity.continueLabel ?? "Continue")}
        <ArrowRight size={16} />
      </button>
    </div>
  );
}

function Completion({ activity, onRestart }: { activity: Activity; onRestart: () => void }) {
  const c = activity.completion;
  return (
    <div className="px-6 py-7 sm:px-8">
      <p className="font-display text-xl text-reading">{c.heading}</p>
      {c.subheading ? <p className="mt-1 text-muted">{c.subheading}</p> : null}

      {c.cards?.length ? (
        <ul className="mt-5 grid gap-3 sm:grid-cols-3">
          {c.cards.map((card, i) => (
            <li key={i} className="rounded-2xl border border-line p-5">
              <p className="text-xs font-bold uppercase tracking-[0.1em] text-blue">{card.label}</p>
              <p className="mt-2 leading-relaxed text-reading">{card.text}</p>
            </li>
          ))}
        </ul>
      ) : null}

      {c.takeaway ? (
        <div className="mt-5 rounded-2xl bg-blue-50 p-5">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-blue">{c.takeawayHeading ?? "Your key takeaway"}</p>
          <p className="mt-1.5 leading-relaxed text-reading">{c.takeaway}</p>
        </div>
      ) : null}

      {c.transition ? <p className="mt-5 leading-relaxed text-muted">{c.transition}</p> : null}

      <div className="mt-5 flex flex-wrap gap-3">
        <a href="#workbook-title" className="btn btn-primary">
          Develop your own inquiry
        </a>
        <button type="button" onClick={onRestart} className="btn btn-ghost">
          {c.restartLabel ?? "Practise again"}
        </button>
      </div>
    </div>
  );
}
