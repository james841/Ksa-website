"use client";

import { useState } from "react";
import { Play } from "@/components/ui/icons";
import { useLite } from "@/lib/lite";

/**
 * Click-to-load video. Nothing from YouTube or Vimeo is downloaded until the
 * learner presses play.
 *
 * The panel used to carry two lines estimating the download in megabytes. The
 * client asked for them to go, so the only words left are the ones that say
 * what the button does. Nothing about the behaviour changed: the video is
 * still not fetched until it is pressed, which is what actually saved the
 * data. The data-saver notice below stays, because it points a learner who
 * has asked for less data at the notes and audio instead.
 */
export function LessonVideo({ embed, title, hasLightOption }: { embed: string; title: string; hasLightOption: boolean }) {
  const [on, setOn] = useState(false);
  const lite = useLite(false);

  if (on) {
    const sep = embed.includes("?") ? "&" : "?";
    // Vimeo accepts a starting quality, and Bunny can cap quality at the size the
    // player is actually drawn at, which on a phone is a large saving. YouTube
    // picks quality itself (use the gear icon to lower it).
    const quality = lite
      ? embed.includes("player.vimeo.com")
        ? "&quality=240p"
        : embed.includes("mediadelivery.net")
          ? "&levelCap=true"
          : ""
      : "";
    return (
      <iframe
        src={`${embed}${sep}autoplay=1${quality}`}
        title={title}
        className="size-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }

  return (
    <div className="flex size-full flex-col items-center justify-center gap-4 bg-ink px-6 text-center text-white">
      <button
        suppressHydrationWarning
        type="button"
        onClick={() => setOn(true)}
        className="group grid size-20 place-items-center rounded-full bg-blue text-white transition-transform hover:scale-105 focus-visible:outline-white sm:size-24"
        aria-label={`Play video: ${title}`}
      >
        <Play size={30} className="translate-x-0.5" />
      </button>
      <div>
        <p className="font-display text-lg font-semibold">Play the video</p>
        {lite && hasLightOption ? (
          <p className="mx-auto mt-3 max-w-md rounded-full bg-white/10 px-4 py-1.5 text-xs text-white/85">Data saver is on. The notes and audio below cover this lesson without video.</p>
        ) : null}
      </div>
    </div>
  );
}
