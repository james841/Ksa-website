import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseForLearner } from "@/lib/data/learning";
import { buildWorkbook } from "@/lib/workbook/build";
import { PrintButton } from "@/components/courses/print-button";
import { ArrowLeft, Download } from "@/components/ui/icons";

/*
 * The learner's whole Topic Development Portfolio on one page.
 *
 * Two ways out of it: a Word file for anyone who will keep editing, and the
 * browser's own print dialogue for a PDF. Printing is how the PDF is made on
 * purpose: serverless hosting has no Word and no LibreOffice to convert with,
 * and every browser and phone can already save a page as PDF. The print styles
 * below are what make that come out looking like a document rather than a
 * screenshot of a website.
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

  const written = doc.lessons.filter((l) => l.answer.trim() || l.fields.some((f) => f.value.trim())).length;

  return (
    <div className="min-h-dvh bg-mist py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/learn/${slug}/${data.ordered[0]?.id ?? ""}`} className="btn btn-ghost btn-sm">
            <ArrowLeft size={16} /> Back to the course
          </Link>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/workbook/${data.course.id}`} className="btn btn-ghost btn-sm">
              <Download size={15} /> Word
            </a>
            <PrintButton />
          </div>
        </div>

        <article className="mt-5 rounded-2xl bg-white p-7 ring-1 ring-line sm:p-10 print:rounded-none print:p-0 print:ring-0">
          <header className="border-b border-line pb-6 text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-blue">Knowledge Space Academy</p>
            <h1 className="mt-2 font-display text-3xl text-reading">{doc.courseTitle}</h1>
            <p className="mt-2 text-sm text-muted">
              Topic Development Portfolio · {doc.learner} ·{" "}
              {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            </p>
            <p className="mt-1 text-sm text-muted print:hidden">
              {written} of {doc.lessons.length} lessons started
            </p>
          </header>

          {doc.lessons.map((l) => (
            <section key={`${l.code}-${l.title}`} className="break-inside-avoid border-b border-line py-7 last:border-0">
              <p className="text-sm text-muted">{l.unit}</p>
              <h2 className="mt-1 font-display text-xl text-reading">
                {l.code ? <span className="mr-2 text-blue">{l.code}</span> : null}
                {l.title}
              </h2>
              {l.outcome ? <p className="mt-2 text-sm leading-relaxed text-muted">{l.outcome}</p> : null}

              {l.question ? (
                <div className="mt-5">
                  <p className="font-semibold text-reading">Practice before feedback</p>
                  <p className="mt-1.5 whitespace-pre-line leading-relaxed text-reading">{l.question}</p>
                  {l.options.length ? (
                    <ul className="mt-2 space-y-1">
                      {l.options.map((o, i) => (
                        <li key={i} className={l.choice === i ? "font-semibold text-reading" : "text-muted"}>
                          <span className="mr-2">{l.choice === i ? "☒" : "☐"}</span>
                          {String.fromCharCode(65 + i)}. {o}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {l.task ? <p className="mt-2 leading-relaxed text-reading">{l.task}</p> : null}
                  {!l.options.length || l.answer.trim() ? <Answer value={l.answer} label="Your answer" /> : null}
                </div>
              ) : null}

              {l.fields.length ? (
                <div className="mt-6">
                  <p className="font-semibold text-reading">Develop your own inquiry</p>
                  {l.fields.map((f) => (
                    <div key={f.label} className="mt-3">
                      <Answer value={f.value} label={f.label} help={f.help} />
                    </div>
                  ))}
                </div>
              ) : null}

              {l.review ? <p className="mt-5 text-sm leading-relaxed text-muted">Review: {l.review}</p> : null}
            </section>
          ))}
        </article>
      </div>
    </div>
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
