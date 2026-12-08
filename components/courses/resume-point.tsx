"use client";

import { useEffect, useRef } from "react";
import { recordLessonVisit } from "@/app/actions/learning";

/*
 * Remembers where the learner is.
 *
 * Opening a lesson is what tells us where someone stopped. Marking a lesson
 * complete already recorded it, but people usually close a tab in the middle
 * of a lesson rather than at the end of one, and were sent back to the last
 * lesson they finished instead of the one they were reading.
 *
 * Renders nothing, runs once per lesson, and failure is ignored: losing the
 * place is a small thing, and it is not worth an error in front of a learner.
 */
export function ResumePoint({ lessonId }: { lessonId: string }) {
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (sent.current === lessonId) return;
    sent.current = lessonId;
    // React runs effects twice in development; the ref above makes that one write.
    void recordLessonVisit(lessonId).catch(() => {});
  }, [lessonId]);

  return null;
}
