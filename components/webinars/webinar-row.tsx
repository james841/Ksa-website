import Link from "next/link";
import { Cover } from "@/components/ui/cover";
import { LocalTime } from "@/components/ui/local-time";
import { ArrowRight, Calendar, Globe } from "@/components/ui/icons";

export type WebinarListItem = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  speakerName: string | null;
  startsAt: Date;
  coverImage: string | null;
  status: string;
};

/*
 * One webinar in a list.
 *
 * The poster used to sit in a fixed 4:3 box, so next to two lines of title and
 * a summary it ended halfway down and left a hole under itself. It now fills
 * the height of whatever is beside it: the grid stretches both columns to the
 * taller one, the picture has no aspect ratio of its own any more, and the
 * date line is pushed to the bottom of the text column so the two sides end
 * level.
 *
 * The poster is shown whole rather than cropped to fill, because it is a
 * flyer with writing on it. A blurred copy of the same picture fills whatever
 * is left of the box.
 */
export function WebinarRow({ w, past = false }: { w: WebinarListItem; past?: boolean }) {
  const cancelled = w.status === "cancelled";

  return (
    <article className="group grid grid-cols-[96px_1fr] gap-4 border-t border-line py-7 first:border-t-0 sm:grid-cols-[13rem_1fr] sm:gap-7">
      {/*
       * On a phone the title wraps to six or seven lines, so a stretched
       * poster would be a tall strip of mostly blur. There it keeps its own
       * shape at the top of the row; from tablet width up it stretches to
       * whatever height the text beside it comes to.
       */}
      <Link
        href={`/webinars/${w.slug}`}
        tabIndex={-1}
        aria-hidden
        className="block aspect-[4/3] self-start overflow-hidden rounded-2xl ring-1 ring-line/70 sm:aspect-auto sm:self-stretch"
      >
        <Cover
          title={w.title}
          image={w.coverImage}
          fit="contain"
          className="size-full transition-transform duration-500 group-hover:scale-[1.03] sm:min-h-[8rem]"
          sizes="(min-width: 640px) 13rem, 96px"
        />
      </Link>

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-[0.1em] ${
              cancelled ? "bg-[#fdeaea] text-[#9c2a22]" : past ? "bg-mist text-muted" : "bg-blue-50 text-blue"
            }`}
          >
            {cancelled ? null : (
              <span className={`size-1.5 rounded-full ${past ? "bg-muted" : "bg-blue"}`} aria-hidden />
            )}
            {cancelled ? "Cancelled" : past ? "Past webinar" : "Live webinar"}
          </span>
          <span className="rounded-full bg-[#eaf6ef] px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-[0.1em] text-success">
            {past ? "Recorded" : "Free"}
          </span>
        </div>

        <h3 className="mt-2.5 font-display text-xl leading-snug text-ink sm:text-[1.4rem]">
          <Link href={`/webinars/${w.slug}`} className="transition-colors hover:text-blue">
            {w.title}
          </Link>
        </h3>

        <p className="mt-2 hidden max-w-2xl text-[0.95rem] leading-relaxed text-muted sm:block">{w.summary}</p>

        {/* mt-auto keeps this on the bottom line, so the text column and the
            poster beside it finish together however long the title runs. */}
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-4 text-sm text-ink/75">
          <span className="flex items-center gap-1.5 font-semibold text-ink">
            <Calendar size={15} className="text-blue" /> <LocalTime iso={w.startsAt.toISOString()} />
          </span>
          <span className="flex items-center gap-1.5">
            <Globe size={15} className="text-muted" /> Online via Zoom
          </span>
          {w.speakerName ? <span className="text-muted">with {w.speakerName}</span> : null}
          <Link
            href={`/webinars/${w.slug}`}
            className="ml-auto hidden items-center gap-1.5 font-semibold text-blue sm:inline-flex"
          >
            {past ? "Watch" : "Save my place"}
            <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </article>
  );
}
