/*
 * Why PayFast says "Generated signature does not match submitted signature".
 *
 * That error means PayFast built a different string from the one we built.
 * There are only a few ways that happens, and this prints enough to tell them
 * apart without printing any secret in full:
 *
 *   1. A passphrase set here but not on the PayFast account, or the other way
 *      round. This is the usual one. The passphrase is part of the string that
 *      is hashed, so one extra piece on our side changes the whole hash.
 *   2. A value that differs by a space, a line break or an accent.
 *   3. Sandbox credentials posted to the live site, or live to the sandbox.
 *
 * Note that PayFast's shared sandbox account (merchant 10000100) HAS a
 * passphrase saved on it, so testing against it without one always fails.
 * This script says so outright when it sees that combination.
 *
 * Run it with: npx tsx --env-file=.env scripts/payfast-check.ts
 */
import { checkoutFields, payfastConfig, portfolioFeeCents, siteIsLocal } from "../lib/payments/payfast-core";

const mask = (s: string) => (s ? `${s.slice(0, 2)}…${s.slice(-2)} (${s.length} characters)` : "not set");

const cfg = payfastConfig();
const site = process.env.NEXT_PUBLIC_SITE_URL ?? "(NEXT_PUBLIC_SITE_URL not set)";

console.log("\nPayFast configuration");
console.log("  Mode             ", cfg.sandbox ? "sandbox" : "LIVE");
console.log("  Merchant ID      ", cfg.merchantId || "not set");
console.log("  Merchant key     ", mask(cfg.merchantKey));
console.log("  Passphrase       ", cfg.passphrase ? mask(cfg.passphrase) : "not set");
console.log("  Site URL         ", site);
console.log("  Treated as local ", siteIsLocal() ? "yes, so the three URLs are left out" : "no");
console.log("  Portfolio fee    ", portfolioFeeCents() ? `${(portfolioFeeCents() / 100).toFixed(2)}` : "not set, so no fee is charged");

if (!cfg.ready) {
  console.log("\nPayments are switched off: set PAYFAST_MERCHANT_ID and PAYFAST_MERCHANT_KEY.\n");
  process.exit(0);
}

// A sample of what the browser would post, so the string can be read.
const { action, fields } = checkoutFields({
  reference: "KSA-TEST-0001",
  amountCents: 29900,
  itemName: "Topic Development Portfolio: Build Your Research Topic",
  itemDescription: "Your completed portfolio, to download and keep.",
  firstName: "Amara",
  email: "amara@example.com",
  courseSlug: "build-your-research-topic",
});

console.log("\nA sample payment would post to\n ", action);
console.log("\nThe fields, in the order they are posted:");
for (const [k, v] of fields) console.log(`  ${k.padEnd(17)} ${k === "merchant_key" ? mask(v) : v}`);

// PayFast's shared sandbox account has a passphrase saved on it. Posting to it
// without one is the single most common cause of the signature error in testing.
const SANDBOX_ACCOUNT = "10000100";
const SANDBOX_PASSPHRASE = "jt7NOE43FZPn";
const sharedSandbox = cfg.sandbox && cfg.merchantId === SANDBOX_ACCOUNT;

if (sharedSandbox && !cfg.passphrase) {
  console.log(
    [
      "",
      "FOUND IT. You are posting to PayFast's shared sandbox account",
      `(merchant ${SANDBOX_ACCOUNT}) with no passphrase, but that account has one`,
      "saved on it. The passphrase is part of the string being hashed, so PayFast",
      "builds a different hash and rejects ours.",
      "",
      "Add this line to .env, then restart the dev server:",
      "",
      `  PAYFAST_PASSPHRASE=${SANDBOX_PASSPHRASE}`,
      "",
      "That value is PayFast's own published test passphrase, from their official",
      "PHP SDK. It is not a secret and it is not used for real money.",
      "",
    ].join("\n"),
  );
  process.exit(0);
}

if (sharedSandbox && cfg.passphrase !== SANDBOX_PASSPHRASE) {
  console.log(
    [
      "",
      "NOTE. You are on PayFast's shared sandbox account but the passphrase is not",
      `the published test one (${SANDBOX_PASSPHRASE}). Unless you set your own in a`,
      "sandbox dashboard, that mismatch alone will fail the signature.",
    ].join("\n"),
  );
}

console.log(
  [
    "",
    "What to check, in this order:",
    cfg.passphrase
      ? "  1. A passphrase IS set here. Open the PayFast dashboard, Settings, and confirm"
      : "  1. NO passphrase is set here. Open the PayFast dashboard, Settings, and confirm",
    cfg.passphrase
      ? "     the same passphrase is saved on the account, character for character."
      : "     no passphrase is saved on the account either. If one is saved there, copy it",
    cfg.passphrase ? "     If the account has none, remove PAYFAST_PASSPHRASE from .env." : "     into PAYFAST_PASSPHRASE.",
    `  2. The merchant ID above must be the ${cfg.sandbox ? "sandbox" : "live"} one, matching the mode.`,
    "  3. Restart the dev server after changing .env. Next.js reads it once, at start.",
    "",
  ].join("\n"),
);
