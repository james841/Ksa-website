import "server-only";
import { promises as dns } from "node:dns";
// `export *` below re-exports these for other files, but does not put them in
// this file's own scope, so anything used here has to be imported by name too.
import { PAYFAST_LIVE, PAYFAST_SANDBOX, payfastConfig, randsFromCents, signature } from "./payfast-core";

/*
 * Building and signing a payment lives in payfast-core, and is re-exported
 * here so every page that already imports from this file keeps working. What
 * stays here is the half that talks to PayFast's servers.
 */
export * from "./payfast-core";

const VALIDATE_LIVE = "https://www.payfast.co.za/eng/query/validate";
const VALIDATE_SANDBOX = "https://sandbox.payfast.co.za/eng/query/validate";
// Their own documentation points at this one when the others are blocked.
const VALIDATE_FALLBACK = "https://api.payfast.co.za/eng/query/validate";

/** PayFast's own servers. The ITN must come from one of these. */
const PAYFAST_HOSTS = ["www.payfast.co.za", "sandbox.payfast.co.za", "w1w.payfast.co.za", "w2w.payfast.co.za"];

/*
 * PayFast (South Africa).
 *
 * How a course payment works:
 *   1. The learner presses "Pay with PayFast". We save a payment row as pending
 *      and send them to /checkout/<id>.
 *   2. That page posts a signed form to PayFast and they pay there.
 *   3. PayFast calls /api/payfast/notify behind the scenes (the ITN). We check
 *      the signature, that the call really came from PayFast, that the amount
 *      matches, and ask PayFast to confirm it. Only then is the learner enrolled.
 *   4. The learner is sent back to the course page either way.
 *
 * Step 3 is what counts: a learner who closes the browser after paying still
 * gets access, and nobody can grant themselves access by faking the return URL.
 */

/** The signature PayFast sent must match the one we work out from the same fields. */
function itnSignatureMatches(body: Record<string, string>) {
  const { passphrase } = payfastConfig();
  const fields = Object.entries(body).filter(([k]) => k !== "signature") as Array<[string, string]>;
  return signature(fields, passphrase) === body.signature;
}

/** The call must come from one of PayFast's own servers. */
async function fromPayfast(ip: string | null) {
  if (!ip) return false;
  const lists = await Promise.all(
    PAYFAST_HOSTS.map((host) =>
      dns.resolve4(host).catch(() => [] as string[]),
    ),
  );
  return lists.flat().includes(ip);
}

/** A request PayFast's firewall is happy with: form encoded, with a named sender. */
const PAYFAST_HEADERS = {
  "Content-Type": "application/x-www-form-urlencoded",
  "User-Agent": "KnowledgeSpaceAcademy/1.0 (+https://knowledgespaceacademy.com)",
  Accept: "text/plain, */*",
};

/**
 * PayFast confirms the data really came from them.
 *
 * The www address has been answering 403 for some merchants, so api.payfast.co.za
 * is tried next; it runs the same check. A 403 from both is reported as a refusal
 * rather than a pass, so a payment is never granted on a check that did not run.
 */
async function confirmWithPayfast(body: Record<string, string>) {
  const { sandbox } = payfastConfig();
  const urls = sandbox ? [VALIDATE_SANDBOX] : [VALIDATE_LIVE, VALIDATE_FALLBACK];
  const form = new URLSearchParams(body).toString();
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: "POST", headers: PAYFAST_HEADERS, body: form });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith("VALID")) return true;
      console.error(`[payfast] ${url} answered ${res.status}: ${text.slice(0, 120)}`);
    } catch (e) {
      console.error(`[payfast] could not reach ${url}: ${(e as Error).message}`);
    }
  }
  return false;
}

/**
 * Can this server reach PayFast at all? Used by the admin page so a 403 or a
 * blocked network shows up as a plain sentence instead of a failed payment.
 */
export async function checkPayfastReachable(): Promise<{ url: string; status: string }[]> {
  const { sandbox } = payfastConfig();
  const urls = sandbox ? [PAYFAST_SANDBOX, VALIDATE_SANDBOX] : [PAYFAST_LIVE, VALIDATE_LIVE, VALIDATE_FALLBACK];
  return Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { method: "GET", headers: PAYFAST_HEADERS, signal: AbortSignal.timeout(8000) });
        return { url, status: res.status === 403 ? "403 blocked" : `${res.status} ${res.ok ? "reachable" : ""}`.trim() };
      } catch (e) {
        return { url, status: `could not connect (${(e as Error).message})` };
      }
    }),
  );
}

export type ItnCheck = { ok: true } | { ok: false; reason: string };

/** All four checks. Any failure means the payment is ignored. */
export async function verifyItn(body: Record<string, string>, ip: string | null, expectedCents: number): Promise<ItnCheck> {
  if (!itnSignatureMatches(body)) return { ok: false, reason: "signature does not match" };
  if (!(await fromPayfast(ip))) return { ok: false, reason: `request came from ${ip ?? "an unknown address"}, not PayFast` };
  const paid = Math.round(Number.parseFloat(body.amount_gross ?? "0") * 100);
  if (!Number.isFinite(paid) || Math.abs(paid - expectedCents) > 1) return { ok: false, reason: `amount ${body.amount_gross} does not match ${randsFromCents(expectedCents)}` };
  if (!(await confirmWithPayfast(body))) return { ok: false, reason: "PayFast did not confirm the data" };
  return { ok: true };
}
