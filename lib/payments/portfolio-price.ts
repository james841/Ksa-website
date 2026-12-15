/**
 * What the finished portfolio costs, by where the learner lives.
 *
 * The client's figures are R349 in South Africa and US$45 outside Africa. Both
 * are marked "confirmed: false" in his own document, and he left the rest of
 * Africa unset, so none of them is written into the code as a fact: they are
 * the defaults for environment variables he can change without a deploy, and
 * the rest of Africa falls back to the South African price until he decides.
 *
 * PAYFAST ONLY SETTLES IN RAND. A price quoted in dollars therefore cannot be
 * charged as dollars through this gateway. Rather than quietly take rand from
 * someone who agreed to a dollar figure, the dollar price is shown only when
 * there is a rate to convert it with (PORTFOLIO_USD_ZAR), and the rand amount
 * that will actually be charged is shown beside it. With no rate set, everyone
 * is quoted and charged the rand price, which is at least true.
 */

/** ISO 3166-1 alpha-2 for the African Union's members, plus the territories on the continent. */
const AFRICA = new Set([
  "DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM", "CF", "TD", "KM", "CG", "CD", "CI", "DJ", "EG", "GQ", "ER", "SZ",
  "ET", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR", "LY", "MG", "MW", "ML", "MR", "MU", "YT", "MA", "MZ", "NA",
  "NE", "NG", "RE", "RW", "SH", "ST", "SN", "SC", "SL", "SO", "ZA", "SS", "SD", "TZ", "TG", "TN", "UG", "EH", "ZM",
  "ZW",
]);

const cents = (name: string, fallback: number) => {
  const raw = Number.parseInt(process.env[name]?.trim() ?? "", 10);
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
};

/** The rate to turn the dollar price into the rand that PayFast will take. */
function usdToZar() {
  const raw = Number.parseFloat(process.env.PORTFOLIO_USD_ZAR?.trim() ?? "");
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

export type PortfolioPrice = {
  /** What the learner is quoted, in the smallest unit of `currency`. */
  quotedCents: number;
  quotedCurrency: string;
  /** What PayFast will actually take, always in rand. */
  chargeCents: number;
  /** True when the quote is in another currency and converted to charge it. */
  converted: boolean;
};

/**
 * The price for one learner.
 *
 * `country` is the ISO code from their own profile answer. Unknown or missing
 * is treated as South Africa, because that is the only price that can be
 * charged without a conversion rate and guessing a dearer one is worse.
 */
export function portfolioPrice(country: string | null | undefined): PortfolioPrice {
  const za = cents("PORTFOLIO_PRICE_ZA_CENTS", 34900);
  const intl = cents("PORTFOLIO_PRICE_INTL_CENTS", 4500);
  const code = (country ?? "").toUpperCase();

  // South Africa, anywhere else in Africa, and anywhere unknown: the rand price.
  // The client has not set a price for the rest of Africa, so it is not invented.
  if (!code || AFRICA.has(code)) {
    return { quotedCents: za, quotedCurrency: "ZAR", chargeCents: za, converted: false };
  }

  const rate = usdToZar();
  if (!rate) {
    // No agreed rate, so the dollar figure cannot honestly be quoted.
    return { quotedCents: za, quotedCurrency: "ZAR", chargeCents: za, converted: false };
  }

  const currency = process.env.PORTFOLIO_INTL_CURRENCY?.trim() || "USD";
  return {
    quotedCents: intl,
    quotedCurrency: currency,
    chargeCents: Math.round((intl / 100) * rate) * 100,
    converted: true,
  };
}

/** Whether the portfolio has to be paid for at all. */
export const portfolioIsPaid = () => cents("PORTFOLIO_PRICE_ZA_CENTS", 34900) > 0;
