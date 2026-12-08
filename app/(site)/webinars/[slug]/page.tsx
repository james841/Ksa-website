import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getWebinarBySlug } from "@/lib/data/public";
import { getCurrentUser } from "@/lib/auth/session";
import { db, schema } from "@/lib/db";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Cover } from "@/components/ui/cover";
import { LocalTime } from "@/components/ui/local-time";
import { RegisterButton } from "@/components/webinars/register-button";
import { JsonLd } from "@/components/seo/json-ld";
import { markdownToHtml } from "@/lib/email";
import { Globe, Users, Download, CheckCircle } from "@/components/ui/icons";
import { absoluteUrl, siteUrl } from "@/lib/utils";
import { nowMs } from "@/lib/now";

export async function generateMetadata({ params }: PageProps<"/webinars/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const w = await getWebinarBySlug(slug);
  if (!w) return { title: "Webinar not found", robots: { index: false } };
  return {
    title: `${w.title} (Free Webinar)`,
    description: w.summary,
    alternates: { canonical: `/webinars/${w.slug}` },
    openGraph: { type: "article", url: `/webinars/${w.slug}`, title: w.title, description: w.summary, ...(w.coverImage ? { images: [w.coverImage] } : {}) },
  };
}

export default function WebinarPage({ params }: PageProps<"/webinars/[slug]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <WebinarDetail params={params} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="bg-mist">
      <div className="container-x animate-pulse py-24">
        <div className="h-4 w-48 rounded bg-mist-200" />
        <div className="mt-10 h-14 max-w-2xl rounded bg-mist-200" />
        <div className="mt-6 h-5 max-w-xl rounded bg-mist-200" />
      </div>
    </div>
  );
}

async function WebinarDetail({ params }: Pick<PageProps<"/webinars/[slug]">, "params">) {
  const { slug } = await params;
  const w = await getWebinarBySlug(slug);
  if (!w) notFound();
  await connection(); // "past or upcoming" depends on the current time
  const isPast = w.startsAt.getTime() < nowMs() - 2 * 3600_000;
  const end = w.endsAt ?? new Date(w.startsAt.getTime() + 60 * 60_000);
  const minutes = Math.round((end.getTime() - w.startsAt.getTime()) / 60_000);

  return (
    <>
      {/*
       * White at the top so the title and summary are plain black on white,
       * which is the easiest thing on the page to read, then a soft field
       * underneath so the description and the sign-up card sit on something.
       *
       * There is no "Free live webinar" line above the title any more. Every
       * page under /webinars is a free live webinar, so the label took the
       * most valuable line on the page to say nothing.
       */}
      <section className="bg-white">
        <div className="container-x grid gap-10 pb-14 pt-10 lg:grid-cols-12 lg:gap-14 lg:pb-20">
          <div className="lg:col-span-7">
            <Breadcrumbs items={[{ name: "Webinars", path: "/webinars" }, { name: w.title, path: `/webinars/${w.slug}` }]} />
            <h1 className="mt-8 font-display text-[clamp(2.1rem,5vw,3.4rem)] font-bold leading-[1.08] text-reading">{w.title}</h1>

            {w.status === "cancelled" ? (
              <p className="mt-5 inline-block rounded-xl bg-[#fdeaea] px-4 py-2.5 font-semibold text-danger">
                This session has been cancelled.
              </p>
            ) : isPast ? (
              <p className="mt-5 inline-block rounded-xl bg-mist px-4 py-2.5 text-reading">This session has already taken place.</p>
            ) : null}

            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-reading/80">{w.summary}</p>

            {/* The date reads as a date, not as another line of text. */}
            <div className="mt-8 flex flex-wrap items-stretch gap-x-6 gap-y-4 rounded-2xl bg-mist p-5 ring-1 ring-line sm:p-6">
              <div className="flex min-w-0 items-center gap-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-blue text-white">
                  <span className="text-[0.7rem] font-bold uppercase tracking-[0.1em] opacity-90">
                    <LocalTime iso={w.startsAt.toISOString()} mode="month" />
                  </span>
                  <span className="font-display text-2xl font-bold leading-none">
                    <LocalTime iso={w.startsAt.toISOString()} mode="day" />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-reading">
                    <LocalTime iso={w.startsAt.toISOString()} mode="date" />
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">
                    <LocalTime iso={w.startsAt.toISOString()} mode="time" /> · {minutes} minutes
                  </span>
                </span>
              </div>

              <ul className="flex min-w-0 flex-col justify-center gap-1.5 text-sm text-reading sm:border-l sm:border-line sm:pl-6">
                <li className="flex items-center gap-2">
                  <Globe size={16} className="shrink-0 text-blue" /> Online via Zoom
                </li>
                {w.speakerName ? (
                  <li className="flex items-center gap-2">
                    <Users size={16} className="shrink-0 text-blue" />
                    <span className="min-w-0">
                      {w.speakerName}
                      {w.speakerTitle ? <span className="text-muted">, {w.speakerTitle}</span> : null}
                    </span>
                  </li>
                ) : null}
              </ul>
            </div>

            {/* On a phone the sign-up card is a long way down, so the hero
                carries a link to it. */}
            {w.status === "cancelled" || isPast ? null : (
              <a href="#register" className="btn btn-primary mt-7 lg:hidden">
                Save my free place
              </a>
            )}
          </div>

          <div className="lg:col-span-5">
            <Cover
              title={w.title}
              image={w.coverImage}
              fit="contain"
              className="aspect-[4/3] rounded-[1.6rem] shadow-lift ring-1 ring-line"
              sizes="(max-width:1024px) 92vw, 480px"
              priority
            />
          </div>
        </div>
      </section>

      <section className="bg-mist py-14 lg:py-20">
        <div className="container-x grid gap-8 lg:grid-cols-12 lg:gap-12">
          <article
            className="prose-ksa max-w-none rounded-[1.5rem] bg-white p-7 ring-1 ring-line sm:p-10 lg:col-span-7"
            dangerouslySetInnerHTML={{ __html: markdownToHtml(w.description || w.summary) }}
          />
          <aside id="register" className="scroll-mt-24 lg:col-span-5">
            <div className="sticky top-28 overflow-hidden rounded-[1.5rem] bg-white shadow-lift ring-1 ring-line">
              {w.status === "cancelled" ? (
                <p className="p-7 font-semibold text-danger">This webinar has been cancelled.</p>
              ) : isPast ? (
                <div className="p-7">
                  <p className="font-display text-xl text-reading">This session is over</p>
                  <p className="mt-2 text-muted">
                    See{" "}
                    <Link href="/webinars" className="font-semibold text-blue underline">
                      what is coming up next
                    </Link>
                    .
                  </p>
                </div>
              ) : (
                <>
                  <div className="border-b border-line bg-blue-50 px-7 py-5">
                    <p className="font-display text-2xl text-reading">Save your free place</p>
                    <p className="mt-1 text-sm text-muted">No charge, and no card needed.</p>
                  </div>
                  <div className="p-7">
                    <Suspense fallback={<div className="h-12 animate-pulse rounded-full bg-mist-200" />}>
                      <Registration slug={w.slug} webinarId={w.id} full={!!w.capacity && w.registrations >= w.capacity} />
                    </Suspense>

                    <ul className="mt-6 space-y-2.5 border-t border-line pt-5 text-sm text-reading">
                      <li className="flex items-start gap-2.5">
                        <CheckCircle size={17} className="mt-px shrink-0 text-success" /> The Zoom link is emailed to you
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle size={17} className="mt-px shrink-0 text-success" /> It is also in your dashboard
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle size={17} className="mt-px shrink-0 text-success" /> Cancel at any time
                      </li>
                    </ul>

                    <a
                      href={`/api/webinars/${w.slug}/ics`}
                      className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-blue hover:underline"
                    >
                      <Download size={16} /> Add to my calendar
                    </a>
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      </section>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Event",
          name: w.title,
          description: w.summary,
          startDate: w.startsAt.toISOString(),
          endDate: end.toISOString(),
          eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
          eventStatus: w.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
          location: { "@type": "VirtualLocation", url: absoluteUrl(`/webinars/${w.slug}`) },
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: 0, priceCurrency: "USD", availability: "https://schema.org/InStock", url: absoluteUrl(`/webinars/${w.slug}`) },
          organizer: { "@id": `${siteUrl}/#organization`, name: "Knowledge Space Academy", url: siteUrl },
          ...(w.speakerName ? { performer: { "@type": "Person", name: w.speakerName } } : {}),
          ...(w.coverImage ? { image: absoluteUrl(w.coverImage) } : {}),
        }}
      />
    </>
  );
}

async function Registration({ slug, webinarId, full }: { slug: string; webinarId: string; full: boolean }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="space-y-3">
        <Link href={`/register?next=${encodeURIComponent(`/webinars/${slug}`)}`} className="btn btn-primary w-full py-3.5">
          Create a free account to register
        </Link>
        <Link href={`/login?next=${encodeURIComponent(`/webinars/${slug}`)}`} className="btn btn-ghost w-full">
          I already have an account
        </Link>
      </div>
    );
  }
  const [reg] = await db
    .select({ id: schema.webinarRegistrations.id })
    .from(schema.webinarRegistrations)
    .where(and(eq(schema.webinarRegistrations.webinarId, webinarId), eq(schema.webinarRegistrations.userId, user.id)))
    .limit(1);
  if (reg) {
    return (
      <div className="space-y-4">
        <p className="flex items-center gap-2 font-semibold text-success">
          <CheckCircle size={20} /> You are registered
        </p>
        <Link href="/dashboard/webinars" className="btn btn-dark w-full">View joining details</Link>
        <RegisterButton slug={slug} registered />
      </div>
    );
  }
  if (full) return <p className="font-semibold text-ink">This webinar is full.</p>;
  return <RegisterButton slug={slug} registered={false} />;
}
