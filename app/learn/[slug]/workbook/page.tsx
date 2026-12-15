import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseEvaluation, getCourseForLearner, hasFinishedCourse } from "@/lib/data/learning";
import { buildWorkbook, type WorkbookEntry, type WorkbookLesson } from "@/lib/workbook/build";
import { PrintButton } from "@/components/courses/print-button";
import { startPortfolioPayment } from "@/app/actions/payments";
import { CourseEvaluation } from "@/components/courses/course-evaluation";
import { formatPrice } from "@/lib/payments/payfast";
import { ArrowLeft, Book, Check, Download, File, Lock } from "@/components/ui/icons";

/*
 * The learner's whole Topic Development Portfolio on one page.
 *
 * It is laid out as a document, not as a dashboard: a title page, a contents
 * strip, then one section per lesson. That is what it is going to be once it
 * is printed or opened in Word, so it is worth looking like one on screen too.
 *
 * Everything the learner wrote is here: the workbook fields, the practice
 * stages answered in writing, and their clinic work, each in its own labelled
 * block so a reader can tell their own thinking apart from the course's
 * prompts.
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
  const clinicCases = doc.lessons.reduce((n, l) => n + l.clinic.length, 0);
  const practiceNotes = doc.lessons.reduce((n, l) => n + l.practice.length, 0);

  return (
    <div className="min-h-dvh bg-mist pb-16 print:bg-white print:pb-0">
      {/* Kept to hand while scrolling a long document, and out of the printed copy. */}
      <div className="sticky top-0 z-20 border-b border-line bg-mist/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-3">
          <Link href={`/learn/${slug}/${data.ordered[0]?.id ?? ""}`} className="btn btn-ghost btn-sm shrink-0">
            <ArrowLeft size={16} /> <span className="hidden sm:inline">Back to the course</span>
            <span className="sm:hidden">Course</span>
          </Link>
          {doc.downloadable ? (
            <div className="flex shrink-0 gap-2">
              <a href={`/api/workbook/${data.course.id}`} className="btn btn-ghost btn-sm">
                <Download size={15} /> Word
              </a>
              <PrintButton />
            </div>
          ) : (
            <form action={startPortfolioPayment.bind(null, data.course.id)} className="shrink-0">
              <button type="submit" className="btn btn-primary btn-sm">
                <Lock size={14} /> Unlock · {formatPrice(doc.quotedCents, doc.quotedCurrency)}
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-5">
        {doc.unlocked ? null : <PayForIt courseId={data.course.id} doc={doc} pct={pct} />}

        <article className="mt-5 overflow-hidden rounded-2xl bg-white ring-1 ring-line print:rounded-none print:ring-0">
          {/* The title page. Navy, so the document opens on something that reads
              as a cover rather than as the first paragraph. */}
          <header className="bg-ink px-7 py-10 text-center sm:px-10 print:bg-white print:px-0 print:py-0 print:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky print:text-blue">Knowledge Space Academy</p>
            <h1 className="mt-3 font-display text-3xl leading-tight text-white sm:text-4xl print:text-reading">{doc.courseTitle}</h1>
            <p className="mt-4 font-display text-lg text-cream print:text-reading">Topic Development Portfolio</p>
            <p className="mt-1 text-sm text-sky/90 print:text-muted">
              {doc.learner} · {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </header>

          {/* What is in the document, in numbers. Worth saying plainly: the
              clinic and the practice writing used to be missing from it. */}
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line text-center print:hidden">
            <Stat value={`${doc.written}/${doc.total}`} label={doc.total === 1 ? "workbook entry" : "workbook entries"} />
            <Stat value={practiceNotes} label={practiceNotes === 1 ? "practice note" : "practice notes"} />
            <Stat value={clinicCases} label={clinicCases === 1 ? "clinic case" : "clinic cases"} />
          </div>

          <div className="px-7 sm:px-10 print:px-0">
            {open.length > 1 ? <Contents lessons={open} /> : null}


            {open.map((l) => (
              <Entry key={`${l.code}-${l.title}`} lesson={l} />
            ))}

            {held.length ? <Held lessons={held} finalUnit={doc.finalUnit} /> : null}
          </div>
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

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="px-3 py-4">
      <p className="font-display text-xl text-reading">{value}</p>
      <p className="mt-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">{label}</p>
    </div>
  );
}

/** Jumps down a long document. Anchors, so it works on a printed copy's own terms. */
function Contents({ lessons }: { lessons: WorkbookLesson[] }) {
  const units: { unit: string; lessons: WorkbookLesson[] }[] = [];
  lessons.forEach((l) => {
    const last = units.at(-1);
    if (last && last.unit === l.unit) last.lessons.push(l);
    else units.push({ unit: l.unit, lessons: [l] });
  });

  return (
    <nav className="mt-7 rounded-xl bg-mist p-5 print:hidden" aria-label="Contents">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Contents</p>
      <div className="mt-3 space-y-3">
        {units.map((u) => (
          <div key={u.unit}>
            <p className="text-sm font-semibold text-reading">{u.unit}</p>
            <ul className="mt-1 space-y-1">
              {u.lessons.map((l) => (
                <li key={`${l.code}-${l.title}`}>
                  <a href={`#${anchor(l)}`} className="text-sm text-muted underline-offset-2 hover:text-blue hover:underline">
                    {l.code ? <span className="mr-1.5 font-semibold">{l.code}</span> : null}
                    {l.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

const anchor = (l: WorkbookLesson) =>
  `entry-${(l.code ?? l.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** One lesson of the portfolio, as it reads when it is open. */
function Entry({ lesson: l }: { lesson: WorkbookLesson }) {
  return (
    <section
      id={anchor(l)}
      className="break-inside-avoid scroll-mt-20 border-t border-line py-8 print:py-6"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{l.unit}</p>
      <h2 className="mt-1.5 font-display text-2xl leading-snug text-reading">
        {l.code ? <span className="mr-2 text-blue">{l.code}</span> : null}
        {l.title}
      </h2>
      {l.outcome ? <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted">{l.outcome}</p> : null}

      {l.fields.length ? (
        <Block icon={<Book size={14} />} title="Develop your own inquiry" note={l.intro}>
          {l.fields.map((f) => (
            <Answer key={f.label} {...f} />
          ))}
        </Block>
      ) : null}

      {l.practice.length ? (
        <Block icon={<Check size={14} />} title="Your practice notes" note="What you wrote while working through the practice in this lesson.">
          {l.practice.map((f, i) => (
            <Answer key={`${f.label}-${i}`} {...f} />
          ))}
        </Block>
      ) : null}

      {l.clinic.length ? (
        <Block icon={<File size={14} />} title={l.clinic.length === 1 ? "Clinic case" : `Clinic · ${l.clinic.length} cases`}>
          <div className="space-y-4">
            {l.clinic.map((c, i) => (
              <div key={`${c.patient}-${i}`} className="break-inside-avoid rounded-xl bg-mist p-5 print:bg-white print:p-0 print:pt-4">
                <p className="font-display text-base leading-snug text-reading">{c.patient}</p>
                {c.route || c.openedExample ? (
                  <p className="mt-1 text-xs text-muted">
                    {[c.route, c.openedExample ? "worked example opened" : null].filter(Boolean).join("  ·  ")}
                  </p>
                ) : null}
                <div className="mt-3 space-y-3">
                  {c.entries.map((e) => (
                    <div key={e.label}>
                      <p className="text-sm font-semibold text-reading">{e.label}</p>
                      <p className="mt-1 whitespace-pre-line leading-relaxed text-reading">{e.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Block>
      ) : null}

      {l.review ? (
        <p className="mt-6 rounded-lg bg-mist px-4 py-3 text-sm leading-relaxed text-muted print:bg-white print:px-0">
          <span className="font-semibold text-reading">Review: </span>
          {l.review}
        </p>
      ) : null}
    </section>
  );
}

/** A labelled group inside one lesson, so the three kinds of writing read apart. */
function Block({
  icon,
  title,
  note,
  children,
}: {
  icon: ReactNode;
  title: string;
  note?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="mt-7">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-blue">
        <span className="text-blue">{icon}</span>
        {title}
      </p>
      {note ? <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-muted">{note}</p> : null}
      <div className="mt-3 space-y-4">{children}</div>
    </div>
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
    <section className="mt-4 border-t border-line pt-8 pb-2">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-muted">
        <Lock size={14} /> Saved, and waiting for {finalUnit}
      </p>

      <div className="mt-4 space-y-5">
        {units.map((u) => (
          <div key={u.unit}>
            <p className="text-sm font-semibold text-reading">{u.unit}</p>
            <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl ring-1 ring-line">
              {u.lessons.map((l) => (
                <li key={`${l.code}-${l.title}`} className="flex items-start gap-3 bg-mist/50 px-4 py-2.5 sm:items-center">
                  <span className={`mt-0.5 shrink-0 sm:mt-0 ${l.written || l.extra ? "text-success" : "text-muted/60"}`}>
                    {l.written || l.extra ? <Check size={14} /> : <Lock size={13} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-muted">
                      {l.code ? <span className="mr-2 font-semibold text-muted/80">{l.code}</span> : null}
                      {l.title}
                    </span>
                    {heldCount(l) ? <span className="mt-0.5 block text-xs text-muted/80 sm:hidden">{heldCount(l)}</span> : null}
                  </span>
                  <span className="hidden shrink-0 text-xs text-muted/80 sm:block">{heldCount(l)}</span>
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
 * How much is saved for a locked lesson, counting every kind of writing.
 * Empty when there is genuinely nothing to count, so the row says nothing
 * rather than printing a placeholder.
 */
function heldCount(l: WorkbookLesson) {
  const bits: string[] = [];
  if (l.total) bits.push(`${l.written} of ${l.total} written`);
  if (l.extra) bits.push(`${l.extra} more`);
  return bits.join(" · ");
}

/**
 * The portfolio is finished and readable; the file costs something.
 *
 * It says what the money is for and what is already free, because a charge
 * that appears at the end of a course without explanation reads as a trick.
 */
/**
 * The one card above the document while it is still locked.
 *
 * It has to do two honest things at once: show the learner that their work is
 * all there and counted, and say plainly what the money buys. What it must not
 * do is imply the writing is held hostage -- every lesson's own record stays
 * open and free on the lesson page, and this says so.
 */
function PayForIt({
  courseId,
  doc,
  pct,
}: {
  courseId: string;
  doc: {
    quotedCents: number;
    quotedCurrency: string;
    priceConverted: boolean;
    feeCents: number;
    written: number;
    total: number;
    extra: number;
    reachedEnd: boolean;
  };
  pct: number;
}) {
  return (
    <section className="mt-5 overflow-hidden rounded-2xl bg-white ring-1 ring-line print:hidden">
      <div className="bg-ink px-6 py-5 text-white sm:px-8">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-sky">
          <Lock size={14} /> Your portfolio, in outline
        </p>
        <p className="mt-2 max-w-prose leading-relaxed text-white/90">
          Everything you have written is saved and listed below. Unlocking it brings the whole thing together to read on one
          page, and lets you take it away as a Word document or a PDF.
        </p>
      </div>

      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-sm font-semibold text-reading">
            {doc.written} of {doc.total} workbook entries written
            {doc.extra ? `, and ${doc.extra} more pieces of your own writing` : ""}
          </p>
          <p className="text-xs text-muted">{doc.reachedEnd ? "You have reached the end of the course" : `${pct}% of the way through`}</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist">
          <div className="h-full rounded-full bg-blue" style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>

        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {[
            ["Free, always", "Every lesson's own record, on its lesson page"],
            ["Free, always", "This outline of the whole portfolio"],
            ["Unlocked", "The whole portfolio together, in full"],
            ["Unlocked", "Word and PDF to keep"],
          ].map(([tag, what], i) => (
            <li key={what} className={`rounded-xl px-4 py-3 text-sm ${i < 2 ? "bg-mist/60" : "bg-blue-50"}`}>
              <span className={`block text-[0.7rem] font-bold uppercase tracking-[0.1em] ${i < 2 ? "text-muted" : "text-blue"}`}>{tag}</span>
              <span className="mt-0.5 block leading-snug text-reading">{what}</span>
            </li>
          ))}
        </ul>

        <form action={startPortfolioPayment.bind(null, courseId)} className="mt-6">
          <button type="submit" className="btn btn-primary">
            <Lock size={16} /> Unlock my portfolio · {formatPrice(doc.quotedCents, doc.quotedCurrency)}
          </button>
        </form>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          One payment, no subscription. PayFast handles the card details and your card number never reaches this website.
          {doc.priceConverted ? ` You will be charged ${formatPrice(doc.feeCents, "ZAR")}, which is this price in rand.` : ""}
        </p>
      </div>
    </section>
  );
}

/** One answer, or a ruled space so a printed copy can still be written on. */
function Answer({ value, label, help, entries }: WorkbookEntry) {
  const written = value.trim();

  /*
   * A field whose boxes repeat is set out entry by entry -- each search, each
   * audit row, each action -- because run together as one paragraph they stop
   * being a record of anything.
   */
  if (entries) {
    return (
      <div>
        <p className="text-sm font-semibold text-reading">{label}</p>
        {entries.length ? (
          <div className="mt-2 space-y-3">
            {entries.map((e, i) => (
              <div key={`${e.title}-${i}`} className="break-inside-avoid rounded-xl bg-mist px-4 py-3 print:bg-white print:px-0">
                <p className="text-sm font-semibold text-reading">{e.title}</p>
                <dl className="mt-1.5 space-y-1.5">
                  {e.boxes.map((b) => (
                    <div key={b.label}>
                      <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{b.label}</dt>
                      <dd className="whitespace-pre-line leading-relaxed text-reading">{b.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-1.5 text-sm italic text-muted">Nothing recorded here yet.</p>
        )}
      </div>
    );
  }

  return (
    <div>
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
