export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export function absoluteUrl(path = "/") {
  return `${siteUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shortFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatDate(d: Date | string | null | undefined, short = false) {
  if (!d) return "";
  return (short ? shortFmt : dateFmt).format(new Date(d));
}

export function formatDateTime(d: Date | string | null | undefined, timeZone = "Africa/Lagos") {
  if (!d) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(new Date(d));
}

export function initials(name: string) {
  return name
    .replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/**
 * How to label a module in a list of them.
 *
 * Courses loaded from a content file carry the author's own numbering in the
 * title ("Unit 1: Finding a starting point"). Printing "Module 1." in front of
 * that gives "Module 1. Unit 1: …", so the author's label is used when there is
 * one and a plain "Module n" only when there is not.
 */
export function moduleLabel(title: string, index: number) {
  const m = /^(Unit|Module|Part|Section|Week|Day)\s*(\d+)\s*[:.–-]\s*(.+)$/i.exec(title.trim());
  if (m) return { label: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}`, title: m[3] };
  return { label: `Module ${index + 1}`, title };
}

export function toInt(v: unknown, fallback = 0) {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Turn a YouTube, Vimeo, Bunny Stream or other video link into one that can be
 * embedded in the lesson player.
 *
 * Each host hands out more than one kind of link, and only one of them can sit
 * inside a page. Bunny is the easiest to get wrong: its "Direct Play" link on
 * player.mediadelivery.net is a whole web page meant for a browser tab, so a
 * browser refuses to put it in a frame and shows "This content is blocked"
 * instead of the video. The embed link on iframe.mediadelivery.net is the one
 * that belongs here, so a Direct Play link is rewritten into it rather than
 * left to fail.
 */
export function toEmbedUrl(url: string | null | undefined) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}?rel=0&modestbranding=1`;
    if (host.endsWith("youtube.com")) {
      const id = u.searchParams.get("v") ?? u.pathname.split("/").filter(Boolean).pop();
      return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
    }
    if (host === "vimeo.com") return `https://player.vimeo.com/video/${u.pathname.split("/").filter(Boolean)[0]}?dnt=1`;
    // Bunny Stream: /play/<library>/<video> and /embed/<library>/<video> name
    // the same video, and both hosts serve it. Everything is normalised to the
    // documented embed address so either link copied out of Bunny works.
    if (host === "player.mediadelivery.net" || host === "iframe.mediadelivery.net" || host === "video.bunnycdn.com") {
      const parts = u.pathname.split("/").filter(Boolean);
      const [kind, library, video] = parts;
      if ((kind === "play" || kind === "embed") && library && video) {
        return `https://player.mediadelivery.net/embed/${library}/${video}${u.search}`;
      }
    }
    return url;
  } catch {
    return null;
  }
}
