/*
 * Everything needed to build and sign a PayFast payment.
 *
 * Split out from payfast.ts for one reason: that file is marked server-only,
 * which throws the moment anything outside Next's bundler imports it, and the
 * command that diagnoses a bad signature has to be able to run from a plain
 * terminal. Keeping the signing here means that command checks the same code
 * the website uses, rather than a copy of it that can quietly drift.
 *
 * Nothing here reaches the network. The merchant key is read from the
 * environment, and because that variable is not public, Next replaces it with
 * nothing in any browser bundle.
 */
import { createHash } from "node:crypto";
import { absoluteUrl, siteUrl } from "../utils";

export const PAYFAST_LIVE = "https://www.payfast.co.za/eng/process";
export const PAYFAST_SANDBOX = "https://sandbox.payfast.co.za/eng/process";
/* PayFast has been answering 403 on the www validate address for some merchants.
 * api.payfast.co.za serves the same check, so it is tried if www refuses. */

/**
 * True when the website is running on a computer rather than on a real address.
 *
 * It matters here: PayFast sits behind a firewall that rejects a payment whose
 * return, cancel or notify address points at localhost, and the whole page then
 * comes back as "403 ERROR. The request could not be satisfied." from CloudFront.
 * On a local machine those three fields are therefore left out, so the payment
 * page still opens for a look. PayFast cannot reach a laptop anyway, so no access
 * is granted from a local test: that part has to be tested on the live website.
 */
export function siteIsLocal() {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/i.test(siteUrl);
}

export function payfastConfig() {
  const merchantId = process.env.PAYFAST_MERCHANT_ID?.trim() ?? "";
  const merchantKey = process.env.PAYFAST_MERCHANT_KEY?.trim() ?? "";
  const passphrase = process.env.PAYFAST_PASSPHRASE?.trim() ?? "";
  const sandbox = process.env.PAYFAST_SANDBOX === "true";
  return { merchantId, merchantKey, passphrase, sandbox, ready: Boolean(merchantId && merchantKey) };
}

/** True when the website can take card payments. */
export const paymentsEnabled = () => payfastConfig().ready;

/**
 * What a learner pays to download their finished portfolio, in cents.
 *
 * Set PORTFOLIO_FEE_CENTS to switch the fee on, for example 29900 for R299.
 * Left unset it is zero, and the portfolio simply opens for download once the
 * learner reaches the last unit. A price nobody has agreed is worse than no
 * price at all, so there is no default figure here.
 */
export function portfolioFeeCents() {
  const raw = Number.parseInt(process.env.PORTFOLIO_FEE_CENTS?.trim() ?? "", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/** True when the portfolio has to be paid for before it downloads. */
export const portfolioFeeEnabled = () => portfolioFeeCents() > 0 && paymentsEnabled();

export const randsFromCents = (cents: number) => (cents / 100).toFixed(2);
export const formatPrice = (cents: number, currency = "ZAR") =>
  new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: 2 }).format(cents / 100);

/**
 * PayFast's encoding: PHP's urlencode, which is what their own examples use.
 * Spaces become "+", everything else is percent-encoded in upper case.
 *
 * encodeURIComponent leaves ! ' ( ) * ~ alone and urlencode does not, so those
 * six are encoded here by hand. The order of the fields matters too, so the
 * list is never sorted.
 *
 * This deliberately does not trim. It used to, which was a bug: the signature
 * was built from the trimmed value while the form posted the untrimmed one, so
 * one stray space anywhere in a course title produced exactly the error
 * PayFast returns for a bad signature. Values are cleaned once, at the point
 * they go into the field list, so both sides see the same string.
 */
function encode(value: string) {
  return encodeURIComponent(value)
    .replace(/%20/g, "+")
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * What goes into a field, and therefore into the signature.
 *
 * PayFast allows no line breaks in these values and ignores leading and
 * trailing space, so anything that would make their copy differ from ours is
 * removed before either is built.
 */
const clean = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);

export function signature(fields: Array<[string, string]>, passphrase: string) {
  const base = fields
    .filter(([, v]) => v !== "" && v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${encode(v)}`)
    .join("&");
  const withPass = passphrase ? `${base}&passphrase=${encode(passphrase)}` : base;
  return createHash("md5").update(withPass).digest("hex");
}

/** The hidden fields for the form that sends the learner to PayFast. */
export function checkoutFields(o: {
  reference: string;
  amountCents: number;
  itemName: string;
  itemDescription?: string;
  firstName?: string;
  email?: string;
  courseSlug: string;
  /** Where PayFast sends the learner back to. Defaults to the course page. */
  returnPath?: string;
  cancelPath?: string;
}) {
  const { merchantId, merchantKey, passphrase, sandbox } = payfastConfig();
  const local = siteIsLocal();
  // PayFast reads these in the order given, and the signature must use the same order.
  // Empty values are dropped from both the form and the signature, so leaving the
  // three addresses out on a local machine keeps the two in step (see siteIsLocal).
  const fields: Array<[string, string]> = [
    ["merchant_id", merchantId],
    ["merchant_key", merchantKey],
    ["return_url", local ? "" : absoluteUrl(o.returnPath ?? `/courses/${o.courseSlug}?payment=done`)],
    ["cancel_url", local ? "" : absoluteUrl(o.cancelPath ?? `/courses/${o.courseSlug}?payment=cancelled`)],
    ["notify_url", local ? "" : absoluteUrl("/api/payfast/notify")],
    ["name_first", clean(o.firstName ?? "", 100)],
    ["email_address", clean(o.email ?? "", 100)],
    ["m_payment_id", clean(o.reference, 100)],
    ["amount", randsFromCents(o.amountCents)],
    ["item_name", clean(o.itemName, 100)],
    ["item_description", clean(o.itemDescription ?? "", 255)],
  ];
  const sig = signature(fields, passphrase);
  // PayFast ignores blank fields, and the signature above skips them too, so the
  // form must not post them either or the two no longer agree.
  const filled = fields.filter(([, v]) => v !== "");
  return { action: sandbox ? PAYFAST_SANDBOX : PAYFAST_LIVE, fields: [...filled, ["signature", sig] as [string, string]], local };
}

/* ───────────────────────── Checking an ITN ───────────────────────── */
