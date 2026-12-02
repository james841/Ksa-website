import Link from "next/link";
import { Cover } from "@/components/ui/cover";
import { ArrowRight, Book, Clock } from "@/components/ui/icons";

export type CourseListItem = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  level: string;
  durationLabel: string | null;
  coverImage: string | null;
  status: string;
  lessonCount: number;
  lowData?: boolean;
  priceCents?: number;
  currency?: string;
};

const levelLabel: Record<string, string> = { all: "All levels", beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

/*
 * One course in the catalogue.
 *
 * Built to be scanned rather than read: the picture carries the status, one
 * line of facts sits under the title, and the summary is held to two lines so
 * a row of cards lines up instead of stepping up and down.
 */
export function CourseCard({ c }: { c: CourseListItem }) {
  const soon = c.status === "coming_soon";
  const [main, sub] = c.title.split(/:\s*/);
  const price = (c.priceCents ?? 0) > 0;

  return (
    <Link
      href={`/courses/${c.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-3xl bg-white ring-1 ring-line transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift hover:ring-blue/35"
    >
      <div className="relative">
        <Cover title={c.title} label={c.category} image={c.coverImage} hideTitle className="aspect-[16/10]" sizes="(max-width: 640px) 90vw, 360px" />
        {/* A wash at the top so a white badge still reads over a pale photo. */}
        <div aria-hidden className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-coal/35 to-transparent" />
        <span
          className={`absolute left-3.5 top-3.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
            soon ? "bg-white text-ink" : "bg-blue text-white"
          }`}
        >
          {soon ? "Coming soon" : "Available"}
        </span>
        {!soon && price ? (
          <span className="absolute right-3.5 top-3.5 rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
            {new Intl.NumberFormat("en-ZA", { style: "currency", currency: c.currency ?? "ZAR", maximumFractionDigits: 0 }).format((c.priceCents ?? 0) / 100)}
          </span>
        ) : null}
        {!soon && !price ? (
          <span className="absolute right-3.5 top-3.5 rounded-full bg-success px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">Free</span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-[1.05rem] leading-snug text-reading transition-colors group-hover:text-blue">{main}</h3>
        {sub ? <p className="mt-1 text-sm font-medium text-reading/70">{sub}</p> : null}

        {/* The facts as one quiet line, not four boxes competing with the title. */}
        <p className="mt-2 text-xs font-semibold text-muted">
          {c.category} · {levelLabel[c.level] ?? c.level} · Self-paced
          {c.lowData ? <span className="ml-1.5 rounded-md bg-blue-50 px-1.5 py-0.5 text-blue">Low data</span> : null}
        </p>

        {/* The clamp needs its own box: a growing flex item overrides it and the
            cards in a row stop lining up. */}
        <div className="mt-3 flex-1">
          <p className="line-clamp-2 text-sm leading-relaxed text-muted">{c.summary}</p>
        </div>

        <div className="mt-4 flex items-center gap-4 border-t border-line pt-4 text-xs text-muted">
          {c.lessonCount > 0 ? (
            <span className="flex items-center gap-1.5">
              <Book size={14} /> {c.lessonCount} lesson{c.lessonCount === 1 ? "" : "s"}
            </span>
          ) : null}
          {c.durationLabel ? (
            <span className="flex items-center gap-1.5">
              <Clock size={14} /> {c.durationLabel}
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-1.5 font-semibold text-blue">
            {soon ? "Get notified" : "View course"}
            <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
