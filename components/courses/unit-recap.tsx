import { LessonVideo } from "@/components/courses/lesson-video";
import { Check } from "@/components/ui/icons";

/**
 * The unit recap: one video that pulls a unit's three lessons together, shown
 * at the foot of the unit's last lesson.
 *
 * It is deliberately the one card on the page that does not look like the
 * others. Everything above it is navy-on-white and belongs to a single lesson;
 * this is a milestone, so it is dark, it says which unit has just closed, and
 * it names the lessons it is drawing together. A learner scrolling to the end
 * of the third lesson should be able to tell at a glance that something has
 * finished, rather than reading another white box.
 *
 * It sits before the Next button on purpose: the recap is the last thing in
 * the unit, not an extra after the unit is already behind you.
 *
 * `note` stands in for the video when there is no link yet and the unit would
 * otherwise show nothing at all. It is also what a learner gets if the recap
 * is still being recorded.
 */
export function UnitRecap({
  label,
  title,
  embed,
  note,
  lessons,
  done,
}: {
  /** "Unit 2", as the rest of the player writes it. */
  label: string;
  title: string;
  embed: string | null;
  note: string | null;
  /** The lesson titles this recap covers, for the list down the side. */
  lessons: string[];
  /** Whether every lesson in the unit is behind them. */
  done: boolean;
}) {
  if (!embed && !note) return null;

  return (
    <section id="unit-recap" aria-labelledby="unit-recap-title" className="mt-5 scroll-mt-24 overflow-hidden rounded-3xl bg-ink text-white ring-1 ring-ink">
      <div className="px-6 py-6 sm:px-8">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-sky">
          {done ? (
            <>
              <Check size={14} /> {label} complete
            </>
          ) : (
            <>{label} recap</>
          )}
        </p>
        <h2 id="unit-recap-title" className="mt-2 font-display text-2xl leading-tight text-white sm:text-[1.75rem]">
          {title}
        </h2>
        {/* Only promise a video when there is one. Without a link the card
            still earns its place by closing the unit in words. */}
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-sky/90">
          {embed ? "One video across " : "The whole of "}
          {lessons.length === 3 ? "all three lessons of this unit" : `this unit's ${lessons.length || ""} lessons`.trim()}, before you move on.
        </p>

        {/* The lessons being pulled together, so the recap says what it covers
            before it is played rather than after. */}
        {lessons.length ? (
          <ol className="mt-4 grid gap-1.5 sm:grid-cols-3">
            {lessons.map((t, i) => (
              <li key={t} className="flex gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm leading-snug text-white/90">
                <span className="shrink-0 font-semibold text-sky">{i + 1}</span>
                <span className="min-w-0">{t}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      {embed ? (
        <div className="aspect-video bg-coal">
          <LessonVideo key={`recap-${label}`} embed={embed} title={`${label} recap: ${title}`} hasLightOption={Boolean(note)} />
        </div>
      ) : (
        <div className="border-t border-white/10 px-6 py-6 sm:px-8">
          <p className="leading-relaxed text-white/90">{note}</p>
        </div>
      )}
    </section>
  );
}
