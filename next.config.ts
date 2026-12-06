import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy: the browser only loads scripts, styles, fonts and images
 * from this site, and only embeds videos from the listed players. This blocks most
 * injected-script (XSS) attacks even if something slips through.
 * Next.js needs 'unsafe-inline' for its small inline boot scripts; 'unsafe-eval' only in development.
 */
const csp = [
  "default-src 'self'",
  // googletagmanager.com serves the Google Analytics script itself.
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  /*
   * Where the page is allowed to send data. Google Analytics reports to several
   * hosts depending on the visitor's region (region1.google-analytics.com and
   * friends), so the wildcards matter: leave one out and visits quietly go
   * missing from the reports with only a console warning to show for it.
   */
  `connect-src 'self' https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' https:",
  /*
   * Video hosts allowed inside a lesson. Bunny Stream serves its player from
   * both player.mediadelivery.net and iframe.mediadelivery.net, so both are
   * listed: leave one out and the browser refuses the frame and shows "This
   * content is blocked" where the video should be, with nothing in the page
   * itself to explain why.
   */
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com https://player.mediadelivery.net https://iframe.mediadelivery.net",
  "frame-ancestors 'self'",
  /*
   * The checkout page posts the signed payment form to PayFast.
   *
   * Both PayFast domains have to be allowed, not just the one the form posts to.
   * The form posts to www.payfast.co.za, and PayFast answers with a redirect to its
   * payment engine on payment.payfast.io, a different domain altogether. The browser
   * checks this rule again on that redirect, and when the new host is not listed it
   * blocks the whole hand-off and reports the FIRST address instead of the one that
   * failed, which makes the allowed address look like the problem. The result is a
   * "Continue to PayFast" button that appears to do nothing at all.
   *
   * Verified on the live site: www.payfast.co.za/eng/process → 302 →
   * payment.payfast.io/eng/process/payment/<id>. The sandbox keeps the whole flow on
   * sandbox.payfast.co.za, which is why test payments worked while live ones did not.
   */
  "form-action 'self' https://payfast.co.za https://*.payfast.co.za https://payfast.io https://*.payfast.io",
  "base-uri 'self'",
  "object-src 'none'",
  "worker-src 'self' blob:",
  // Only when the live site runs on https (so local "npm start" on http still works).
  ...((process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const immutable = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
    // Larger limit so admins can upload course PDFs and images through server actions.
    serverActions: { bodySizeLimit: "25mb" },
  },
  // Static shell + cached data ("use cache") for very fast public pages.
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  compress: true,
  images: {
    /*
     * Vercel's image optimiser is off.
     *
     * On the Hobby plan it allows 5,000 transformations a month, and a
     * transformation is one image at one width in one format. The settings
     * below offered sixteen widths in two formats, so a single photograph could
     * cost thirty-two of them. The allowance ran out, every optimised image
     * started answering 402 Payment Required, and the site lost its pictures.
     *
     * Turning the optimiser off costs little here, because the images are
     * already small before they are served: admin uploads are re-encoded to
     * WebP as they are uploaded (a 3MB photo becomes 120-250KB) and the
     * illustrations in public/images are WebP already. What is left is the
     * logo, which is a few kilobytes of PNG.
     *
     * The width and format lists are kept, trimmed, so that turning the
     * optimiser back on after a move to a paid plan costs four transformations
     * an image rather than thirty-two. Drop `unoptimized` to do that.
     */
    unoptimized: true,
    formats: ["image/webp"],
    qualities: [60, 75, 85],
    deviceSizes: [640, 1080, 1600, 1920],
    imageSizes: [96, 256],
    minimumCacheTTL: 60 * 60 * 24 * 365,
    localPatterns: [
      { pathname: "/images/**" },
      { pathname: "/brand/**" },
      { pathname: "/media/**" },
    ],
    // The default homepage photo is served from Unsplash's image CDN (free Unsplash License).
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-**" }],
  },
  // The quote form became the service request form; old links still work.
  async redirects() {
    return [{ source: "/request-a-quote", destination: "/request-a-service", permanent: true }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/images/:path*", headers: immutable },
      { source: "/brand/:path*", headers: immutable },
      // Private and admin areas are never stored by browsers or shared caches.
      { source: "/(admin|dashboard|learn)/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
