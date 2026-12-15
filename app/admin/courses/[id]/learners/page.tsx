import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";
import { PageHeader, Panel } from "@/components/admin/ui";
import { BASELINE_FIELDS, CONFIDENCE_FIELDS, COUNTRIES, type IntakeField, PROFILE_FIELDS } from "@/lib/learner-intake";
import { formatDate } from "@/lib/utils";
import { ChevronDown, Download } from "@/components/ui/icons";

/*
 * What the learners on a course said about themselves before starting it.
 *
 * Two readings of the same answers, because they are asked for two different
 * reasons. The counts at the top answer "who takes this course and what do
 * they need", which is what the academy plans around. The table underneath is
 * the individual record, with the account it belongs to, for the times
 * somebody has to be looked up by name.
 *
 * Nothing here is anonymous and nothing pretends to be: these are answers
 * people gave about themselves, tied to their account on purpose, and they
 * sit behind the same course permission as the rest of the admin.
 */
export const instant = false;

export const metadata: Metadata = { title: "Learner intake" };

const COUNTRY_NAME = new Map(COUNTRIES);

/** The answer as a person would read it, rather than as it is stored. */
const show = (f: IntakeField, v: string | undefined) => (f.kind === "country" && v ? (COUNTRY_NAME.get(v) ?? v) : (v ?? ""));

/*
 * The three sets of questions, in the order the learner met them, so the admin
 * reads their answers back in the order they gave them.
 *
 * Every question is listed whether or not it was answered: a blank that is
 * named is information, and a blank that is simply absent looks like a bug.
 */
const SECTIONS: { title: string; note?: string; fields: IntakeField[]; from: "profile" | "baseline" | "confidence" }[] = [
  { title: "About you", fields: PROFILE_FIELDS, from: "profile" },
  { title: "Their research", fields: BASELINE_FIELDS, from: "baseline" },
  {
    title: "Where they started",
    note: "1 Not at all confident to 5 Very confident. Optional, and asked again at the end.",
    fields: CONFIDENCE_FIELDS,
    from: "confidence",
  },
];

const ALL = SECTIONS.flatMap((s) => s.fields);
const SOURCE = new Map(SECTIONS.flatMap((s) => s.fields.map((f) => [f.key, s.from] as const)));

/** One learner's answer to one question, ready to read. */
function valueFor(
  row: { profile: Record<string, string> | null; baseline: Record<string, string> | null; confidence: Record<string, string> | null },
  f: IntakeField,
) {
  const from = SOURCE.get(f.key);
  const raw = from ? (row[from]?.[f.key] ?? "") : "";
  // Several answers to one question are stored joined; read as a list.
  return f.kind === "multi" ? raw.split("; ").filter(Boolean).join(", ") : show(f, raw);
}

export default async function CourseLearners({ params }: PageProps<"/admin/courses/[id]">) {
  await requirePermission("courses");
  const { id } = await params;

  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.id, id)).limit(1);
  if (!course) notFound();

  const rows = await db
    .select({
      userId: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      enrolledAt: schema.enrollments.createdAt,
      profile: schema.learnerProfiles.answers,
      baseline: schema.courseBaselines.answers,
      confidence: schema.confidenceResponses.answers,
    })
    .from(schema.enrollments)
    .innerJoin(schema.users, eq(schema.users.id, schema.enrollments.userId))
    .leftJoin(schema.learnerProfiles, eq(schema.learnerProfiles.userId, schema.enrollments.userId))
    .leftJoin(
      schema.courseBaselines,
      and(eq(schema.courseBaselines.userId, schema.enrollments.userId), eq(schema.courseBaselines.courseId, id)),
    )
    .leftJoin(
      schema.confidenceResponses,
      and(
        eq(schema.confidenceResponses.userId, schema.enrollments.userId),
        eq(schema.confidenceResponses.courseId, id),
        eq(schema.confidenceResponses.phase, "before"),
      ),
    )
    .where(eq(schema.enrollments.courseId, id))
    .orderBy(asc(schema.enrollments.createdAt));

  const answered = rows.filter((r) => r.profile);
  const withBaseline = rows.filter((r) => r.baseline);

  /** How many people gave each answer to one question. */
  function tally(f: IntakeField, pick: (r: (typeof rows)[number]) => Record<string, string> | null) {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const raw = pick(r)?.[f.key];
      if (!raw) continue;
      // A question that takes several answers counts each of them.
      for (const v of f.kind === "multi" ? raw.split("; ") : [raw]) {
        const label = show(f, v);
        if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
      }
    }
    return [...counts].sort((a, b) => b[1] - a[1]);
  }

  const summarised = [
    ...PROFILE_FIELDS.filter((f) => f.options || f.kind === "country").map((f) => ({ f, rows: tally(f, (r) => r.profile) })),
    ...BASELINE_FIELDS.filter((f) => f.options).map((f) => ({ f, rows: tally(f, (r) => r.baseline) })),
  ].filter((s) => s.rows.length);

  return (
    <>
      <PageHeader
        title="Learner intake"
        description={course.title}
        back={{ href: `/admin/courses/${id}`, label: "Back to the course" }}
        actions={
          <a href={`/api/admin/export/intake?course=${id}`} className="btn btn-ghost btn-sm">
            <Download size={15} /> Export CSV
          </a>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat value={rows.length} label="enrolled" />
        <Stat value={answered.length} label="gave their details" of={rows.length} />
        <Stat value={withBaseline.length} label="answered about their research" of={rows.length} />
      </div>

      {/* The shape of the group, question by question. */}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {summarised.map(({ f, rows: counts }) => {
          const top = counts[0]?.[1] ?? 1;
          return (
            <Panel key={f.key} title={f.label}>
              <ul className="space-y-2">
                {counts.slice(0, 8).map(([label, n]) => (
                  <li key={label}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-ink">{label}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-muted">{n}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-mist">
                      <div className="h-full rounded-full bg-blue" style={{ width: `${Math.round((n / top) * 100)}%` }} />
                    </div>
                  </li>
                ))}
                {counts.length > 8 ? <li className="text-xs text-muted">and {counts.length - 8} more</li> : null}
              </ul>
            </Panel>
          );
        })}
      </div>

      {/* What any one learner wrote, in full, against the account that wrote
          it. Collapsed by default because nineteen answers each is a long
          page, with enough on the closed row to find somebody by. */}
      <Panel title="Every learner" className="mt-4">
        {rows.length ? (
          <div className="divide-y divide-line">
            {rows.map((r) => {
              const answered = ALL.filter((f) => valueFor(r, f)).length;
              return (
                <details key={r.userId} className="group py-1" open={rows.length <= 3}>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-2 py-2.5 hover:bg-mist/60">
                    <ChevronDown size={15} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{r.name}</span>
                      <span className="block truncate text-xs text-muted">{r.email}</span>
                    </span>
                    <span className="hidden min-w-0 text-sm text-muted sm:block sm:basis-48 sm:truncate">
                      {r.profile?.academic_status ?? "—"}
                    </span>
                    <span className="hidden text-sm text-muted md:block md:basis-40 md:truncate">
                      {COUNTRY_NAME.get(r.profile?.country ?? "") ?? "—"}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        answered === ALL.length ? "bg-success/15 text-success" : answered ? "bg-blue-50 text-blue" : "bg-mist text-muted"
                      }`}
                    >
                      {answered} of {ALL.length}
                    </span>
                  </summary>

                  <div className="space-y-4 px-2 pb-4 pt-1">
                    {SECTIONS.map((sec) => (
                      <div key={sec.title}>
                        <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted">{sec.title}</p>
                        {sec.note ? <p className="mt-0.5 text-xs text-muted/80">{sec.note}</p> : null}
                        <dl className="mt-2 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                          {sec.fields.map((f) => {
                            const v = valueFor(r, f);
                            return (
                              <div key={f.key} className={f.kind === "textarea" || f.kind === "multi" ? "sm:col-span-2" : undefined}>
                                <dt className="text-xs font-semibold text-muted">{f.label}</dt>
                                <dd className={v ? "leading-relaxed text-ink" : "text-sm italic text-muted/70"}>
                                  {v || "Not answered"}
                                </dd>
                              </div>
                            );
                          })}
                        </dl>
                      </div>
                    ))}

                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-muted">
                      <span>Enrolled {formatDate(r.enrolledAt)}</span>
                      <Link href={`/admin/users/${r.userId}`} className="font-semibold text-blue hover:underline">
                        Open this account
                      </Link>
                    </p>
                  </div>
                </details>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted">Nobody has enrolled on this course yet.</p>
        )}
      </Panel>

      {/* The one free-text question, read on its own: it is where the useful
          surprises are, and it does not reduce to a count. */}
      <Challenges rows={rows} />

      <p className="mt-4 text-xs leading-relaxed text-muted">
        The six confidence ratings are asked again at the end of the course, and the difference between the two is what shows
        whether it worked. {rows.filter((r) => r.confidence).length} of {rows.length} have given their starting ratings.
        Learners are asked not to put confidential research detail in the free-text box.
      </p>
    </>
  );
}

function Stat({ value, label, of }: { value: number; label: string; of?: number }) {
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-line">
      <p className="font-display text-2xl text-ink">
        {value}
        {of !== undefined ? <span className="text-base font-normal text-muted"> of {of}</span> : null}
      </p>
      <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

function Challenges({ rows }: { rows: { userId: string; name: string; baseline: Record<string, string> | null }[] }) {
  const field = BASELINE_FIELDS.find((f) => f.kind === "textarea");
  if (!field) return null;
  const said = rows.filter((r) => (r.baseline?.[field.key] ?? "").trim());
  if (!said.length) return null;

  return (
    <Panel title={field.label} className="mt-4">
      <ul className="space-y-3">
        {said.map((r) => (
          <li key={r.userId} className="rounded-xl bg-mist/60 px-4 py-3">
            <p className="leading-relaxed text-ink">{r.baseline?.[field.key]}</p>
            <p className="mt-1.5 text-xs text-muted">{r.name}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
