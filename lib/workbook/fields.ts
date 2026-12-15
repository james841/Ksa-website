import type { LessonWorkbook, WorkbookField, WorkbookSubField } from "@/lib/db/schema";

/*
 * Where a workbook answer lives.
 *
 * A plain field is stored under its own key. A group -- a search log, the
 * portfolio audit, the three departure actions -- stores one value per box per
 * entry, under `field.entry.box`:
 *
 *     entries.0.f0        the first search's database
 *     audit.3.status      the fourth audit criterion's status
 *     actions.1.a2        the second action's target date
 *
 * Everything a learner writes in a lesson shares one record, so these sit
 * alongside the practice and clinic keys rather than in a store of their own.
 * The prefixes keep them apart.
 *
 * This file is deliberately free of server-only imports: the form that draws
 * the boxes and the action that saves them have to agree about the keys, so
 * they read the rules from the same place rather than each having a copy.
 */

export const subKey = (fieldKey: string, index: number, sub: string) => `${fieldKey}.${index}.${sub}`;

/** The boxes in one entry of a group, whatever kind of group it is. */
export const groupFields = (f: WorkbookField): WorkbookSubField[] => f.fields ?? [];

/**
 * How many entries a group shows.
 *
 * A group with named rows or a fixed count is always that size. One the
 * learner builds up grows with what they have written, with a blank entry on
 * the end to type into, and never shrinks below one.
 */
export function entryCount(f: WorkbookField, saved: Record<string, string>) {
  if (f.rows?.length) return f.rows.length;
  if (f.count) return f.count;
  let used = 0;
  for (let i = 0; i < 50; i++) {
    if (groupFields(f).some((sf) => (saved[subKey(f.key, i, sf.key)] ?? "").trim())) used = i + 1;
  }
  return Math.max(used + 1, 1);
}

/** What one entry is called on screen. */
export function entryTitle(f: WorkbookField, index: number) {
  if (f.rows?.length) return f.rows[index] ?? "";
  return `${f.entryLabel ?? "Entry"} ${index + 1}`;
}

/**
 * Whether a field has been answered.
 *
 * A group is answered when each of its entries has something in it, because a
 * fourteen-row audit with every box required would stop a learner dead. One
 * the learner builds up needs a single entry, not an endless supply.
 */
export function fieldDone(f: WorkbookField, saved: Record<string, string>) {
  if (f.kind !== "group") return Boolean((saved[f.key] ?? "").trim());
  const subs = groupFields(f);
  const filled = (i: number) => subs.some((sf) => (saved[subKey(f.key, i, sf.key)] ?? "").trim());
  if (f.rows?.length) return f.rows.every((_, i) => filled(i));
  if (f.count) return Array.from({ length: f.count }, (_, i) => i).every(filled);
  return filled(0);
}

/** How many of a lesson's workbook fields are still empty. */
export function unansweredCount(workbook: LessonWorkbook | null | undefined, saved: Record<string, string>) {
  return (workbook?.fields ?? []).filter((f) => !fieldDone(f, saved)).length;
}

/**
 * Whether a posted key is one this lesson's workbook actually declares.
 *
 * The number of entries in a group the learner builds up is not known ahead of
 * time, so those are matched by shape. A key that matches nothing is dropped,
 * which is what keeps a tampered form from writing into someone's record.
 */
export function isWorkbookKey(workbook: LessonWorkbook | null | undefined, key: string) {
  for (const f of workbook?.fields ?? []) {
    if (f.kind !== "group") {
      if (f.key === key) return true;
      continue;
    }
    for (const sf of groupFields(f)) {
      const m = key.match(new RegExp(`^${escape(f.key)}\\.(\\d+)\\.${escape(sf.key)}$`));
      if (!m) continue;
      const i = Number(m[1]);
      if (f.rows?.length) return i < f.rows.length;
      if (f.count) return i < f.count;
      return i < 50; // a sane ceiling on entries anyone adds by hand
    }
  }
  return false;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
