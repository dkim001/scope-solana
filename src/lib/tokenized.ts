/**
 * Tokenized stocks, funds, commodities and other off-chain assets wrapped as
 * tokens (xStocks, bStocks, Ondo Global Markets, PreStocks, Backpack
 * Securities, tokenized gold and treasuries, Tradable's credit notes). They
 * trade on Solana and on CoinGecko's lists, but they track a share price or a
 * fund, not a crypto market, so every token list on the site leaves them out.
 *
 * Three signals, any one is enough:
 *  1. CoinGecko categories, by id or by name, when the loader has them.
 *  2. The CoinGecko coin id (issuer naming: "tesla-xstock", "nvidia-bstocks",
 *     "circle-internet-group-ondo-tokenized-stock", "tradable-...").
 *  3. The token's own name and symbol, kept conservative: an issuer word in the
 *     name ("xStock", "Tokenized", "PreStocks", "Securities", a leading
 *     "Backed "), a gold-backed ticker, or a stock ticker with an issuer suffix
 *     (TSLAx, NVDAon, CRCLb) whose name also names that company.
 * Real crypto that merely ends in "x" (DEXX, Xx, MAX, a memecoin called
 * "TSLAx" named "Tesla Moon Rocket" is the edge it accepts) stays in.
 *
 * Checks (expected):
 *   { name: "NVIDIA xStock", symbol: "NVDAx" }                       -> true  (name)
 *   { name: "McDonald's xStock", symbol: "MCDx" }                    -> true  (name)
 *   { name: "OpenAI PreStocks", symbol: "OPENAI" }                   -> true  (name)
 *   { name: "SpaceX - Backpack Securities", symbol: "SPCX" }         -> true  (name)
 *   { name: "Circle (Ondo Tokenized)", symbol: "CRCLon" }            -> true  (name)
 *   { name: "Tesla", symbol: "TSLAx" }                               -> true  (ticker + company)
 *   { name: "S&P 500", symbol: "SPYx" }                              -> true  (ticker + company)
 *   { name: "Tether Gold", symbol: "XAUt0" }                         -> true  (gold ticker)
 *   { coingeckoId: "tradable-na-rent-financing-platform-sstn" }      -> true  (id)
 *   { categories: ["Tokenized Stocks"] }                             -> true  (category name)
 *   { name: "Ondo", symbol: "ONDO", coingeckoId: "ondo-finance" }    -> false (the protocol's own coin)
 *   { name: "Stock Market Meme", categories: ["Stock market-themed"] } -> false (a memecoin about stocks)
 *   { name: "Max coin", symbol: "Max" }                              -> false
 *   { name: "DEXX", symbol: "DEXX" }                                 -> false
 *   { name: "Tesla Moon Rocket", symbol: "TSLA" }                    -> false (no issuer suffix)
 *   { name: "Golden Retriever", symbol: "GOLDEN" }                   -> false
 */

/** CoinGecko category ids for tokenized off-chain assets (from /coins/categories/list, Dec 2026). */
export const TOKENIZED_CATEGORY_IDS: ReadonlySet<string> = new Set([
  "tokenized-products",
  "tokenized-stock",
  "tokenized-pre-ipo-stocks",
  "xstocks-ecosystem",
  "bstocks-ecosystem",
  "prestocks-ecosystem",
  "ondo-tokenized-assets",
  "remora-markets-tokenized-rstocks",
  "backpack-securities-ecosystem",
  "robinhood-chain-stocks-ecosystem",
  "four-meme-tokenized-stocks-4stock",
  "republic-tokenized-pre-ipo-assets",
  "tessera-tokenized-pre-ipo-assets",
  "tokenized-gold",
  "tokenized-silver",
  "tokenized-commodities",
  "tokenized-uranium",
  "tokenized-commodity-exchange-traded-products-etps",
  "tokenized-exchange-traded-funds-etfs",
  "tokenized-exchange-traded-product-etps",
  "tokenized-closed-end-funds-cefs",
  "tokenized-treasuries",
  "tokenized-t-bills",
  "tokenized-money-market-fund-mmfs",
  "tokenized-non-us-government-securities",
  "tokenized-private-credit",
  "tokenized-credit",
  "tokenized-bank-deposit",
  "real-estate",
]);

/**
 * The same categories by display name ("Tokenized Stocks", "BackedFi xStocks
 * Ecosystem"), for loaders that only have names. "Tokenized BTC" (wrapped
 * bitcoin) and "Stock market-themed" (memecoins) are not matched.
 */
const TOKENIZED_CATEGORY_NAME =
  /^tokeni[sz]ed (stocks?|assets|products|pre-ipo|gold|silver|commodit|uranium|exchange-traded|closed-end|treasur|money market|non-us|private credit|credit|bank deposit|real estate)|\b(x|b|r|pre|open)stocks?\b|ondo tokenized|backpack securities|robinhood chain stocks|tokenized stocks|tokenized pre-ipo/i;

/** Coin ids named by the issuers. */
const TOKENIZED_ID = /(^|-)(x|b|r|pre)stocks?(-|$)|tokenized|^backed-|^tradable-/i;

/** Issuer words in a token's own name. */
const TOKENIZED_NAME = /\b(x|b|r|pre)-?stocks?\b|\btokeni[sz]ed\b|^backed\s|\bsecurities\b|\bpre-?ipo\b/i;

/** Gold- and silver-backed tickers. */
const METAL_SYMBOL = /^(xaut0?|paxg|kau|kag|pgold|dgx|cgo)$/i;

/**
 * Stock and fund tickers with the words a tokenized copy's name carries. A
 * symbol is a stock only when it is one of these plus an issuer suffix
 * (x: xStocks, on: Ondo, b: bStocks, r: Remora) and the name has the word too.
 */
const STOCK_TICKERS: Record<string, RegExp> = {
  TSLA: /tesla/i,
  NVDA: /nvidia/i,
  AAPL: /apple/i,
  MSFT: /microsoft/i,
  GOOGL: /alphabet|google/i,
  GOOG: /alphabet|google/i,
  AMZN: /amazon/i,
  META: /meta platforms|meta\b.*(inc|stock|class)/i,
  NFLX: /netflix/i,
  SPY: /s&p|sp ?500/i,
  QQQ: /nasdaq|invesco/i,
  TQQQ: /proshares|nasdaq/i,
  COIN: /coinbase/i,
  HOOD: /robinhood/i,
  MSTR: /strategy/i,
  STRC: /strategy/i,
  CRCL: /circle/i,
  GME: /gamestop/i,
  AMC: /amc entertainment/i,
  AMD: /advanced micro|\bamd\b/i,
  PLTR: /palantir/i,
  INTC: /intel/i,
  ORCL: /oracle/i,
  AVGO: /broadcom/i,
  MCD: /mcdonald/i,
  SPCX: /spacex/i,
  OPENAI: /openai/i,
  ANT: /anthropic/i,
  JPM: /jpmorgan/i,
  LLY: /eli lilly|lilly/i,
  UNH: /unitedhealth/i,
  XOM: /exxon/i,
  KO: /coca-cola/i,
  DIS: /disney/i,
  WMT: /walmart/i,
  COST: /costco/i,
  CSCO: /cisco/i,
  IBM: /\bibm\b/i,
  CRM: /salesforce/i,
  ADBE: /adobe/i,
  UBER: /uber technologies|\buber\b/i,
  ABNB: /airbnb/i,
  PYPL: /paypal/i,
  MU: /micron/i,
  SNDK: /sandisk/i,
  ASML: /asml/i,
  TSM: /taiwan semiconductor|tsmc/i,
  BABA: /alibaba/i,
  ARM: /arm holdings/i,
  RDDT: /reddit/i,
  CRWV: /coreweave/i,
  GLXY: /galaxy digital/i,
  DFDV: /defi development/i,
  SBET: /sharplink/i,
  BMNR: /bitmine/i,
  IBIT: /ishares/i,
  GLD: /spdr gold|gold trust/i,
  SLV: /silver trust|ishares silver/i,
  BRK: /berkshire/i,
  "BRK.B": /berkshire/i,
  V: /\bvisa\b/i,
  MA: /mastercard/i,
};

/** Ticker plus issuer suffix, case as the issuers write it: upper-case ticker, lower-case suffix. */
const ISSUER_SYMBOL = /^([A-Z][A-Z.]{0,5})(x|on|b|r)$/;

export type MaybeTokenized = {
  name?: string | null;
  symbol?: string | null;
  /** CoinGecko coin id, when known */
  coingeckoId?: string | null;
  /** CoinGecko categories (ids or display names), when the loader has them */
  categories?: readonly string[] | null;
};

/** True when the token is a tokenized stock, fund, commodity or other off-chain asset. Never throws. */
export function isTokenizedAsset(t: MaybeTokenized | null | undefined): boolean {
  if (!t) return false;
  const name = (t.name ?? "").trim();
  const symbol = (t.symbol ?? "").trim();
  const id = (t.coingeckoId ?? "").trim();
  if (t.categories?.some((c) => TOKENIZED_CATEGORY_IDS.has(c) || TOKENIZED_CATEGORY_NAME.test(c))) return true;
  if (id && TOKENIZED_ID.test(id)) return true;
  if (name && TOKENIZED_NAME.test(name)) return true;
  if (symbol && METAL_SYMBOL.test(symbol)) return true;
  const m = ISSUER_SYMBOL.exec(symbol);
  if (m && name) {
    const company = STOCK_TICKERS[m[1]];
    if (company?.test(name)) return true;
  }
  return false;
}

/** True when a CoinGecko category (id or display name) is a tokenized-asset category. */
export function isTokenizedCategory(category: { id?: string | null; slug?: string | null; name?: string | null }): boolean {
  const key = category.id ?? category.slug ?? "";
  return (key !== "" && TOKENIZED_CATEGORY_IDS.has(key)) || (!!category.name && TOKENIZED_CATEGORY_NAME.test(category.name));
}
