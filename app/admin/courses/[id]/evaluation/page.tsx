import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";
import { EmptyState, PageHeader, Panel, StatCard } from "@/components/admin/ui";
import { QUESTIONS } from "@/lib/course-evaluation";
import { formatDate } from "@/lib/utils";
import { Download } from "@/components/ui/icons";

/*
 * What learners said about a course, once they had finished it.
 *
 * Three things govern how these numbers are worked out, and all three come
 * from the course author's specification:
 *
 *   - "Not applicable" is not a score. It is counted and shown, but kept out
 *     of every average, so a question people could not answer does not drag
 *     the mean down.
 *   - The recommendation figure is a share of the people who answered that
 *     question, not of everyone who sent the form.
 *   - The response rate is of learners who have *finished* the course, since
 *     nobody else is asked.
 *
 * One row per learner per course, so nobody is counted twice however many
 * times they change their answers.
 */
export const instant = false;

export const metadata: Metadata = { title: "Course feedback" };

export default async function CourseEvaluationReport({ params }: PageProps<"/admin/courses/[id]/evaluation">) {
  await requirePermission("courses");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.id, id)).limit(1);
  if (!course) notFound();

  const [rows, lessons, progress] = await Promise.all([
    db
      .select({ answers: schema.courseEvaluations.answers, updatedAt: schema.courseEvaluations.updatedAt })
      .from(schema.courseEvaluations)
      .where(eq(schema.courseEvaluations.courseId, id))
      .orderBy(desc(schema.courseEvaluations.updatedAt)),
    db
      .select({ id: schema.lessons.id })
      .from(schema.lessons)
      .where(and(eq(schema.lessons.courseId, id), eq(schema.lessons.published, true))),
    db
      .select({ userId: schema.lessonProgress.userId })
      .from(schema.lessonProgress)
      .where(eq(schema.lessonProgress.courseId, id)),
  ]);

  // Someone has finished when they have completed every published lesson.
  const perLearner = new Map<string, number>();
  for (const p of progress) perLearner.set(p.userId, (perLearner.get(p.userId) ?? 0) + 1);
  const finishers = lessons.length ? [...perLearner.values()].filter((n) => n >= lessons.length).length : 0;
  const rate = finishers ? Math.round((rows.length / finishers) * 100) : 0;

  const scored = QUESTIONS.filter((q) => q.kind === "likert" || q.kind === "rating");
  const overall = mean(rows.map((r) => r.answers.Q10));
  const recommend = QUESTIONS.find((q) => q.id === "Q11")!;
  const recCounts = count(rows.map((r) => r.answers.Q11), recommend.options ?? []);
  const recAnswered = recCounts.reduce((n, c) => n + c.n, 0);
  const yes = recCounts.find((c) => c.value === "yes")?.n ?? 0;

  return (
    <>
      <PageHeader
        back={{ href: `/admin/courses/${id}`, label: course.title }}
        title="Course feedback"
        description={
          <>
            {rows.length} evaluation{rows.length === 1 ? "" : "s"} from {finishers} learner{finishers === 1 ? "" : "s"} who
            finished the course. Voluntary, so this is never everyone.
          </>
        }
        actions={
          rows.length ? (
            <a href={`/api/admin/export/evaluations?course=${id}`} className="btn btn-ghost btn-sm">
              <Download size={16} /> Export CSV
            </a>
          ) : null
        }
      />

      {!rows.length ? (
        <EmptyState
          title="No feedback yet"
          text="The evaluation appears on the last lesson once a learner has completed every lesson of the course."
          action={
            <Link href={`/admin/courses/${id}`} className="btn btn-ghost btn-sm">
              Back to the course
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Overall rating" value={overall === null ? "—" : overall.toFixed(1)} hint="Out of 5, question 10" tone="blue" />
            <StatCard
              label="Would recommend"
              value={recAnswered ? `${Math.round((yes / recAnswered) * 100)}%` : "—"}
              hint={`Of the ${recAnswered} who answered that question`}
            />
            <StatCard label="Evaluations" value={rows.length} hint="One per learner, latest version" />
            <StatCard label="Response rate" value={finishers ? `${rate}%` : "—"} hint="Of learners who finished" />
          </div>

          <Panel title="Ratings" description="Averages leave out “not applicable” and unanswered, which is why the counts differ.">
            <div className="space-y-5">
              {scored.map((q) => {
                const values = rows.map((r) => r.answers[q.id]);
                const avg = mean(values);
                const counts = count(values, q.options ?? []);
                const answered = counts.reduce((n, c) => n + c.n, 0);
                const na = counts.find((c) => c.value === "NA")?.n ?? 0;
                return (
                  <div key={q.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <p className="min-w-0 text-sm text-ink">
                        <span className="mr-2 font-mono text-xs text-muted">{q.id}</span>
                        {q.prompt}
                      </p>
                      <p className="shrink-0 text-sm">
                        <span className="font-display text-lg text-ink">{avg === null ? "—" : avg.toFixed(1)}</span>
                        <span className="ml-2 text-muted">
                          {answered - na} scored{na ? ` · ${na} n/a` : ""}
                        </span>
                      </p>
                    </div>
                    <Bars counts={counts} total={answered} />
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel title="Would they recommend it?">
            <Bars counts={recCounts} total={recAnswered} />
          </Panel>

          {QUESTIONS.filter((q) => q.kind === "text").map((q) => {
            const said = rows.map((r) => String(r.answers[q.id] ?? "").trim()).filter(Boolean);
            return (
              <Panel key={q.id} title={q.prompt} description={`${said.length} of ${rows.length} answered this`}>
                {said.length ? (
                  <ul className="space-y-3">
                    {said.map((text, i) => (
                      <li key={i} className="rounded-xl border border-line bg-mist px-4 py-3 text-sm leading-relaxed text-ink">
                        {text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Nobody answered this one.</p>
                )}
              </Panel>
            );
          })}

          <p className="text-xs leading-relaxed text-muted">
            Written answers are shown as learners wrote them and are not anonymised by this page, so with only a handful of
            responses an individual may be recognisable. Treat them as confidential, and do not quote anyone publicly
            without asking them first. Last evaluation received {formatDate(rows[0].updatedAt)}.
          </p>
        </div>
      )}
    </>
  );
}

/** Average of the numeric answers only: "NA" and unanswered are left out. */
function mean(values: (string | number | undefined)[]) {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

/** How many picked each option, in the order the question offers them. */
function count(values: (string | number | undefined)[], options: { value: string; label: string }[]) {
  return options.map((o) => ({
    ...o,
    n: values.filter((v) => v !== undefined && String(v) === o.value).length,
  }));
}

/** The spread of answers, so an average of 4 with a split room is visible. */
function Bars({ counts, total }: { counts: { value: string; label: string; n: number }[]; total: number }) {
  return (
    <ul className="mt-2.5 space-y-1.5">
      {counts.map((c) => (
        <li key={c.value} className="flex items-center gap-3 text-xs">
          <span className="w-28 shrink-0 truncate text-muted">{c.label}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-mist-200">
            <span
              className={`block h-full rounded-full ${c.value === "NA" ? "bg-mist-200" : "bg-blue"}`}
              style={{ width: total ? `${(c.n / total) * 100}%` : "0%" }}
            />
          </span>
          <span className="w-8 shrink-0 text-right tabular-nums text-ink">{c.n}</span>
        </li>
      ))}
    </ul>
  );
}
