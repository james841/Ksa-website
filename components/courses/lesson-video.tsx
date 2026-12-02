"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "@/components/ui/icons";
import { useLite } from "@/lib/lite";

/**
 * Click-to-load video. Nothing from the video host is downloaded until the
 * learner presses play, and the button shows roughly how much data it will use.
 *
 * Two things here are about moving between lessons rather than about playing.
 * Moving from one lesson to the next keeps this component in the same place in
 * the page, so React reuses it: without the reset below, "playing" carried over
 * and the next lesson started its video on its own, and without a fresh iframe
 * the previous player could keep running underneath it. Hence a key on the
 * frame and a blanked source when it goes away.
 */
export function LessonVideo({ embed, title, minutes, hasLightOption }: { embed: string; title: string; minutes: number | null; hasLightOption: boolean }) {
  const [on, setOn] = useState(false);
  const [shownFor, setShownFor] = useState(embed);
  const lite = useLite(false);

  // A different lesson's video: start it unplayed rather than inheriting the
  // last one's state.
  if (shownFor !== embed) {
    setShownFor(embed);
    setOn(false);
  }

  // Rough figures: 240p-360p streams use about 3-5 MB a minute, HD about 15 MB or more.
  const low = minutes ? `${minutes * 3}-${minutes * 5} MB` : "3-5 MB a minute";
  const hd = minutes ? `${minutes * 15} MB or more` : "15 MB a minute or more";

  if (on) return <Frame embed={embed} title={title} lite={lite} />;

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
        <p className="mt-1 text-sm text-white/70">
          About {low} at low quality (240p or 360p), {hd} in HD.
        </p>
        <p className="mt-1 text-xs text-white/55">Lower the quality with the gear icon in the player to save data.</p>
        {lite && hasLightOption ? (
          <p className="mx-auto mt-3 max-w-md rounded-full bg-white/10 px-4 py-1.5 text-xs text-white/85">Data saver is on. The notes and audio below cover this lesson without video.</p>
        ) : null}
      </div>
    </div>
  );
}

function Frame({ embed, title, lite }: { embed: string; title: string; lite: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);

  // Leaving the lesson has to actually stop the sound. Removing the element is
  // not always enough on its own, so the document inside it is thrown away too.
  useEffect(() => {
    const el = ref.current;
    return () => {
      try {
        if (el) el.src = "about:blank";
      } catch {
        // A cross-origin player that refuses this has already gone with the node.
      }
    };
  }, []);

  const sep = embed.includes("?") ? "&" : "?";
  const bunny = embed.includes("mediadelivery.net");
  // Each host spells it differently, and the wrong spelling means the learner
  // presses play twice: once here, once inside the player.
  const autoplay = bunny ? "autoplay=true" : "autoplay=1";
  // Vimeo accepts a starting quality, and Bunny can cap quality at the size the
  // player is actually drawn at, which on a phone is a large saving. YouTube
  // picks quality itself (use the gear icon to lower it).
  const quality = lite ? (embed.includes("player.vimeo.com") ? "&quality=240p" : bunny ? "&levelCap=true" : "") : "";

  return (
    <iframe
      // A new lesson gets a new frame rather than the old one's source swapped,
      // so the previous player is torn down instead of left running.
      key={embed}
      ref={ref}
      src={`${embed}${sep}${autoplay}${quality}`}
      title={title}
      className="size-full"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
