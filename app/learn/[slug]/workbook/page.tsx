import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseEvaluation, getCourseForLearner, hasFinishedCourse } from "@/lib/data/learning";
import { buildWorkbook, type WorkbookLesson } from "@/lib/workbook/build";
import { PrintButton } from "@/components/courses/print-button";
import { startPortfolioPayment } from "@/app/actions/payments";
import { CourseEvaluation } from "@/components/courses/course-evaluation";
import { formatPrice } from "@/lib/payments/payfast";
import { ArrowLeft, Check, Download, Eye, Lock } from "@/components/ui/icons";

/*
 * The learner's whole Topic Development Portfolio on one page.
 *
 * Two ways out of it: a Word file for anyone who will keep editing, and the
 * browser's own print dialogue for a PDF. Printing is how the PDF is made on
 * purpose: serverless hosting has no Word and no LibreOffice to convert with,
 * and every browser and phone can already save a page as PDF. The print styles
 * below are what make that come out looking like a document rather than a
 * screenshot of a website.
 *
 * Until the learner reaches the final unit this page is a preview instead: the
 * unit they are working in, in full, and a locked outline of everything else.
 * buildWorkbook decides that and withholds the locked writing, so this page
 * only has to lay out what it is given.
 */
export const instant = false;

export default async function WorkbookPage({ params }: PageProps<"/learn/[slug]/workbook">) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/learn/${slug}/workbook`)}`);

  const data = await getCourseForLearner(slug, user);
  if (!data) notFound();
  if (!data.enrollment) redirect(`/courses/${slug}`);

  const doc = await buildWorkbook({ courseId: data.course.id, userId: user.id, learnerName: user.name || user.email });
  if (!doc) notFound();

  /*
   * The portfolio page is the other end-of-course screen, and the one a
   * learner is actually looking at in the final unit, so the evaluation is
   * offered here as well as on the last lesson. It is the same single row
   * either way: answering in one place shows as answered in the other.
   */
  const finished = await hasFinishedCourse(user.id, data.course.id);
  const evaluation = finished ? await getCourseEvaluation(user.id, data.course.id) : null;

  const open = doc.lessons.filter((l) => !l.locked);
  const held = doc.lessons.filter((l) => l.locked);
  const pct = doc.total ? Math.round((doc.written / doc.total) * 100) : 0;

  return (
    <div className="min-h-dvh bg-mist py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/learn/${slug}/${data.ordered[0]?.id ?? ""}`} className="btn btn-ghost btn-sm">
            <ArrowLeft size={16} /> Back to the course
          </Link>
          {doc.downloadable ? (
            <div className="flex flex-wrap gap-2">
              <a href={`/api/workbook/${data.course.id}`} className="btn btn-ghost btn-sm">
                <Download size={15} /> Word
              </a>
              <PrintButton />
            </div>
          ) : doc.unlocked ? (
            <form action={startPortfolioPayment.bind(null, data.course.id)}>
              <button type="submit" className="btn btn-primary btn-sm">
                <Download size={15} /> Unlock the download · {formatPrice(doc.feeCents, data.course.currency)}
              </button>
            </form>
          ) : (
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-muted ring-1 ring-line">
              <Lock size={14} /> Download opens in {doc.finalUnit}
            </p>
          )}
        </div>

        {doc.unlocked ? null : <Unlocking doc={doc} pct={pct} />}
        {doc.unlocked && !doc.feePaid ? <PayForIt courseId={data.course.id} currency={data.course.currency} feeCents={doc.feeCents} /> : null}

        <article className="mt-5 rounded-2xl bg-white p-7 ring-1 ring-line sm:p-10 print:rounded-none print:p-0 print:ring-0">
          <header className="border-b border-line pb-6 text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-blue">Knowledge Space Academy</p>
            <h1 className="mt-2 font-display text-3xl text-reading">{doc.courseTitle}</h1>
            <p className="mt-2 text-sm text-muted">
              Topic Development Portfolio · {doc.learner} ·{" "}
              {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            </p>
            <p className="mt-1 text-sm text-muted print:hidden">
              {doc.written} of {doc.total} entries written
            </p>
          </header>

          {doc.unlocked ? null : (
            <p className="mt-6 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
              <Eye size={14} /> Sneak peek · {doc.previewUnit} · {doc.previewUnitTitle}
            </p>
          )}

          {open.map((l) => (
            <Entry key={`${l.code}-${l.title}`} lesson={l} />
          ))}

          {held.length ? <Held lessons={held} finalUnit={doc.finalUnit} /> : null}
        </article>

        <div className="print:hidden">
          {finished ? (
            <CourseEvaluation courseId={data.course.id} answered={Boolean(evaluation)} saved={evaluation?.answers ?? {}} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** One lesson of the portfolio, as it reads when it is open. */
function Entry({ lesson: l }: { lesson: WorkbookLesson }) {
  return (
    <section className="break-inside-avoid border-b border-line py-7 last:border-0">
      <p className="text-sm text-muted">{l.unit}</p>
      <h2 className="mt-1 font-display text-xl text-reading">
        {l.code ? <span className="mr-2 text-blue">{l.code}</span> : null}
        {l.title}
      </h2>
      {l.outcome ? <p className="mt-2 text-sm leading-relaxed text-muted">{l.outcome}</p> : null}

      {l.fields.length ? (
        <div className="mt-6">
          <p className="font-semibold text-reading">Develop your own inquiry</p>
          {l.intro ? <p className="mt-1 text-sm leading-relaxed text-muted">{l.intro}</p> : null}
          {l.fields.map((f) => (
            <div key={f.label} className="mt-3">
              <Answer value={f.value} label={f.label} help={f.help} />
            </div>
          ))}
        </div>
      ) : null}

      {l.review ? <p className="mt-5 text-sm leading-relaxed text-muted">Review: {l.review}</p> : null}
    </section>
  );
}

/**
 * What is waiting behind the lock. The lesson titles and the counts are shown,
 * so a learner can see their work is there and how much of it they have done.
 * The writing itself is not on this page at all.
 */
function Held({ lessons, finalUnit }: { lessons: WorkbookLesson[]; finalUnit: string }) {
  const units: { unit: string; lessons: WorkbookLesson[] }[] = [];
  for (const l of lessons) {
    const last = units.at(-1);
    if (last && last.unit === l.unit) last.lessons.push(l);
    else units.push({ unit: l.unit, lessons: [l] });
  }

  return (
    <section className="mt-8 border-t border-line pt-7">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-muted">
        <Lock size={14} /> Saved, and waiting for {finalUnit}
      </p>

      <div className="mt-4 space-y-5">
        {units.map((u) => (
          <div key={u.unit}>
            <p className="text-sm font-semibold text-reading">{u.unit}</p>
            <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl ring-1 ring-line">
              {u.lessons.map((l) => (
                <li key={`${l.code}-${l.title}`} className="flex items-center gap-3 bg-mist/40 px-4 py-2.5">
                  <span className="shrink-0 text-muted/70">{l.written ? <Check size={14} /> : <Lock size={13} />}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted">
                    {l.code ? <span className="mr-2 font-semibold text-muted/80">{l.code}</span> : null}
                    {l.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted/80">
                    {l.total === 0 ? "—" : l.written ? `${l.written} of ${l.total} written` : "not started"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The portfolio is finished and readable; the file costs something.
 *
 * It says what the money is for and what is already free, because a charge
 * that appears at the end of a course without explanation reads as a trick.
 */
function PayForIt({ courseId, currency, feeCents }: { courseId: string; currency: string; feeCents: number }) {
  return (
    <section className="mt-4 rounded-2xl bg-white p-6 ring-1 ring-line print:hidden">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
        <Check size={14} /> Your portfolio is complete
      </p>
      <p className="mt-2 max-w-prose leading-relaxed text-reading">
        You have reached the end of the course, so your whole portfolio is below to read, as often as you like. To take it
        with you as a Word document or a PDF, there is a one-off fee of{" "}
        <strong className="font-semibold">{formatPrice(feeCents, currency)}</strong>.
      </p>
      <form action={startPortfolioPayment.bind(null, courseId)} className="mt-5">
        <button type="submit" className="btn btn-primary">
          <Download size={16} /> Pay and download
        </button>
      </form>
      <p className="mt-3 text-xs text-muted">
        PayFast handles the card details. Your card number never reaches this website.
      </p>
    </section>
  );
}

/** The card that explains the lock, above the portfolio itself. */
function Unlocking({
  doc,
  pct,
}: {
  doc: {
    finalUnit: string;
    finalUnitTitle: string;
    previewUnit: string | null;
    previewUnitTitle: string;
    lessonsToUnlock: number;
    written: number;
    total: number;
  };
  pct: number;
}) {
  return (
    <section className="mt-4 rounded-2xl bg-blue-50 p-6 ring-1 ring-blue/15 print:hidden">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
        <Lock size={14} /> Your portfolio is still being written
      </p>
      <p className="mt-2 max-w-prose leading-relaxed text-reading">
        {doc.previewUnit ? (
          <>
            Here is {doc.previewUnit}
            {doc.previewUnitTitle ? `, ${doc.previewUnitTitle},` : ""} in full.{" "}
          </>
        ) : null}
        The rest is saved and waiting. Your whole portfolio opens to read and to download when you reach{" "}
        <strong className="font-semibold">{doc.finalUnit}</strong>
        {doc.finalUnitTitle ? `, ${doc.finalUnitTitle}` : ""}, at the end of the course.
      </p>

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-4 text-xs">
          <span className="font-semibold text-reading">
            {doc.written} of {doc.total} entries written
          </span>
          <span className="text-muted">
            {doc.lessonsToUnlock === 0
              ? "Nearly there"
              : `${doc.lessonsToUnlock} ${doc.lessonsToUnlock === 1 ? "lesson" : "lessons"} to go`}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
          <div className="h-full rounded-full bg-blue" style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>
      </div>
    </section>
  );
}

/** One answer, or a ruled space so a printed copy can still be written on. */
function Answer({ value, label, help }: { value: string; label: string; help?: string }) {
  const written = value.trim();
  return (
    <div className="mt-3">
      <p className="text-sm font-semibold text-reading">{label}</p>
      {help ? <p className="mt-0.5 text-sm italic leading-relaxed text-muted">{help}</p> : null}
      {written ? (
        <p className="mt-1.5 whitespace-pre-line leading-relaxed text-reading">{written}</p>
      ) : (
        <div className="mt-2 space-y-5" aria-label="Not filled in yet">
          {[0, 1, 2].map((i) => (
            <div key={i} className="border-b border-line" />
          ))}
        </div>
      )}
    </div>
  );
}
