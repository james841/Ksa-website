"use client";

import { useEffect, useState } from "react";

/**
 * How far through this lesson you have read, as a hairline under the header.
 *
 * The header already shows progress through the whole course, which barely
 * moves inside one lesson. This is the one that moves while you read, and on a
 * long lesson it is the difference between "nearly there" and "no idea".
 */
export function ReadingProgress() {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setPct(scrollable > 40 ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div className="h-0.5 bg-mist-200" aria-hidden>
      <div className="h-full bg-blue transition-[width] duration-150" style={{ width: `${pct}%` }} />
    </div>
  );
}
