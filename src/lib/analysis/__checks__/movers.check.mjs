// Checks for the market-movers why-builder (src/lib/analysis/movers.ts).
// Run from web/: node src/lib/analysis/__checks__/movers.check.mjs
// Node 23.6+ strips the TypeScript types itself; the module has no runtime imports.
import assert from "node:assert/strict";
import { buildReason, dayTicks, describesMove, evidenceFor, excludeWhy, factKind, fitScore, laneLines, laneScale, leadLine, moverTheme, namesCoin, pickMovers, scaleLabel, scalePos, scaleTicks, sectorMove, tiedTo, titleMentions, weekChange } from "../movers.ts";

const NOW = Date.parse("2026-12-03T16:30:00Z");
const H = 3600 * 1000;
const sec = (ms) => Math.floor(ms / 1000);

/** A coin with plain defaults; override what a case needs. */
function coin(over = {}) {
  return {
    id: "zcash",
    symbol: "ZEC",
    name: "Zcash",
    image: null,
    rank: 11,
    price: 900,
    change1h: 0.5,
    change24h: 14.4,
    change7d: 27.8,
    marketCap: 15_304e6,
    marketCapChange24h: 14.4,
    volume24h: 2_012e6,
    ath: 3191,
    athDate: Date.parse("2016-10-28T00:00:00Z"),
    spark7d: [],
    href: "https://www.coingecko.com/en/coins/zcash",
    external: true,
    solanaMint: null,
    ...over,
  };
}

const MOVES = [
  { id: "quantum-resistant", name: "Quantum-Resistant", marketCap: 17_721e6, change24h: 14.21 },
  { id: "privacy-coins", name: "Privacy Coins", marketCap: 22_328e6, change24h: 5.24 },
  { id: "pantera-capital-portfolio", name: "Pantera Capital Portfolio", marketCap: 50_000e6, change24h: 20 },
  { id: "layer-1", name: "Layer 1 (L1)", marketCap: 1_576_286e6, change24h: -7.38 },
  { id: "decentralized-options", name: "Options", marketCap: 1_795e6, change24h: -8.49 },
  { id: "data-availability", name: "Data Availability", marketCap: 5_224e6, change24h: 8.49 },
];
const ZEC_CATS = ["Smart Contract Platform", "Privacy Coins", "Layer 1 (L1)", "Pantera Capital Portfolio", "Quantum-Resistant"];
const MARKET = { btc24h: -8.8, total24h: -8.1 };

function input(over = {}) {
  return { coin: coin(), now: NOW, keyed: false, insights: null, headlines: null, categories: ZEC_CATS, categoryMoves: MOVES, market: MARKET, ...over };
}

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}\n${e.message}`);
    process.exitCode = 1;
  }
}

/* ---------- a. CoinGecko insight ---------- */

check("a. an insight tied to the coin in the last 24h is the reason", () => {
  const r = buildReason(
    input({
      keyed: true,
      insights: [
        { title: "Old take on Zcash", postedAt: sec(NOW - 30 * H), relatedCoinIds: ["zcash"] },
        { title: "Zcash rallies as privacy demand returns", postedAt: sec(NOW - 2 * H), relatedCoinIds: ["zcash"] },
        { title: "Monero slides", postedAt: sec(NOW - 1 * H), relatedCoinIds: ["monero"] },
      ],
      headlines: [],
    }),
  );
  assert.equal(r.source, "insight");
  assert.equal(r.text, "Zcash rallies as privacy demand returns");
  assert.equal(r.meta, "14:30 UTC");
  // The sector move is kept as a supporting fact.
  assert.ok(r.facts[0].startsWith("Quantum-Resistant up"), r.facts.join(" | "));
});

check("a. among tied insights, the one describing the move wins over a newer unrelated one (live ZEC titles, 3 Dec)", () => {
  const r = buildReason(
    input({
      keyed: true,
      insights: [
        { title: "Winklevoss-Backed Cypherpunk Expands Zcash Mining Operations", postedAt: sec(NOW - 0.5 * H), relatedCoinIds: ["zcash"] },
        { title: "Zcash Unveils Bonsai Quantum System, ZEC rises 13%", postedAt: sec(NOW - 1.5 * H), relatedCoinIds: ["zcash"] },
        { title: "Zcash May Add Bonsai Post-Quantum Signatures to Transparent Pool", postedAt: sec(NOW - 4.5 * H), relatedCoinIds: ["zcash"] },
      ],
      headlines: [],
    }),
  );
  assert.equal(r.text, "Zcash Unveils Bonsai Quantum System, ZEC rises 13%");
  // A title describing the opposite move ranks below a neutral one.
  assert.ok(fitScore("ZEC drops 5%", 14) < fitScore("Zcash mining expands", 14));
  assert.ok(fitScore("BLOOMBERG: Bitcoin rout deepens", -8.8) < fitScore("Bitcoin plunges nearly 14% as crypto market falls below $2 trillion", -8.8));
});

check("a. Solana insights tagged wrapped-solana count for SOL", () => {
  assert.equal(tiedTo({ title: "Memecoin launches surge", relatedCoinIds: ["wrapped-solana"] }, { id: "solana", name: "Solana", symbol: "SOL" }), true);
});

/* ---------- b. Headline ---------- */

check("b. a tied news headline is the reason, worded as news with source and time", () => {
  const r = buildReason(
    input({
      keyed: true,
      insights: [],
      headlines: [
        { title: "How to buy Zcash", url: "https://www.coingecko.com/learn/zec", source: "CoinGecko", postedAt: sec(NOW - 1 * H), relatedCoinIds: ["zcash"], type: "guide" },
        { title: "Zcash jumps 14% as quantum worries hit Bitcoin", url: "https://example.com/a", source: "CoinDesk", postedAt: sec(NOW - 3 * H), relatedCoinIds: ["zcash", "bitcoin"], type: "news" },
        { title: "Zcash week ahead", url: "https://example.com/old", source: "Decrypt", postedAt: sec(NOW - 26 * H), relatedCoinIds: ["zcash"], type: "news" },
      ],
    }),
  );
  assert.equal(r.source, "headline");
  assert.equal(r.text, "Zcash jumps 14% as quantum worries hit Bitcoin");
  assert.equal(r.href, "https://example.com/a");
  assert.equal(r.meta, "CoinDesk 13:30 UTC");
});

check("b. an item describing the opposite move is never shown; one describing no move is a mention, not the reason; yesterday's stamp carries its date", () => {
  const loser = coin({ change24h: -12, marketCapChange24h: -12 });
  const r = buildReason(
    input({
      coin: loser,
      keyed: true,
      insights: [{ title: "ZEC surges 20% on upgrade news", postedAt: sec(NOW - 20 * H), relatedCoinIds: ["zcash"] }],
      headlines: [{ title: "Zcash governance poll opens", url: "https://example.com/p", source: "The Defiant", postedAt: sec(NOW - 22 * H), relatedCoinIds: ["zcash"], type: "news" }],
      categories: [],
    }),
  );
  assert.equal(r.source, "market");
  assert.equal(r.also.label, "In the news");
  assert.equal(r.also.text, "Zcash governance poll opens");
  // 22 hours before 16:30 UTC on 3 Dec is 18:30 UTC on 2 Dec.
  assert.equal(r.also.meta, "The Defiant 2 Dec 18:30 UTC");
  assert.doesNotMatch(JSON.stringify(r), /surges/);
});

/* ---------- Live 3 Dec cases: insights that don't describe the move ---------- */

const LIVE_MARKET = { btc24h: -8.7, total24h: -8.7 };

check("live ASTER: a 15% fall with a quantum-migration insight reads as the market, the insight as a labelled mention", () => {
  const aster = coin({ id: "aster-2", symbol: "ASTER", name: "Aster", change24h: -15.2, marketCapChange24h: -15.2, marketCap: 760e6, volume24h: 167e6, change7d: -9 });
  const r = buildReason(
    input({
      coin: aster,
      keyed: true,
      insights: [{ title: "Aster Considers Quantum-Resistant Infrastructure Migration", postedAt: sec(NOW - 5.5 * H), relatedCoinIds: ["aster-2"] }],
      headlines: [],
      categories: [],
      market: LIVE_MARKET,
    }),
  );
  assert.equal(r.source, "market");
  assert.equal(r.text, "Moved with the market: BTC −8.7% over the same 24h");
  assert.equal(r.brief, "Moved with the market");
  assert.deepEqual(r.also, { kind: "insight", label: "In CoinGecko insights", text: "Aster Considers Quantum-Resistant Infrastructure Migration", meta: "11:00 UTC", href: null });
});

check("live CARDS: a listing bid on a 12% fall is a mention; nothing else fits, so no catalyst is found", () => {
  const cards = coin({ id: "collector-crypt", symbol: "CARDS", name: "Collector Crypt", change24h: -12.3, marketCapChange24h: -12.3, marketCap: 120e6, volume24h: 30e6, change7d: -30 });
  const r = buildReason(
    input({
      coin: cards,
      keyed: true,
      insights: [{ title: "Collector Crypt\u2019s CARDS Competes for Nova Markets Listing", postedAt: sec(NOW - 3 * H), relatedCoinIds: ["collector-crypt"] }],
      headlines: [],
      categories: [],
      // BTC barely moved, so the market doesn't explain it either.
      market: { btc24h: -1, total24h: -1 },
    }),
  );
  assert.equal(r.source, "none");
  assert.equal(r.text, "No catalyst found in CoinGecko's data");
  assert.equal(r.also.label, "In CoinGecko insights");
  assert.match(r.also.text, /Nova Markets Listing/);
  assert.equal(r.brief, "No catalyst found; traded 25% of its market cap in 24h");
});

check("live NEAR: a report release on an 11.8% rise while BTC fell is a mention, and the rise against BTC is the fact", () => {
  const near = coin({ id: "near", symbol: "NEAR", name: "NEAR Protocol", change24h: 11.8, marketCapChange24h: 11.8, marketCap: 4_530e6, volume24h: 400e6, change7d: 4 });
  const r = buildReason(
    input({
      coin: near,
      keyed: true,
      insights: [{ title: "NEAR Protocol Releases SHIELD Black Liquidity Report", postedAt: sec(NOW - 2 * H), relatedCoinIds: ["near"] }],
      headlines: [],
      categories: ["Data Availability"],
      market: LIVE_MARKET,
    }),
  );
  assert.equal(r.source, "none");
  assert.equal(r.also.text, "NEAR Protocol Releases SHIELD Black Liquidity Report");
  assert.equal(r.brief, "No catalyst found; rose while BTC fell 8.7% (24h)");
  assert.ok(r.facts.includes("Rose while BTC fell 8.7% (24h)"), r.facts.join(" | "));
});

check("live BTC: an insight that describes the fall is the reason, and the best headline rides along as also in the news", () => {
  const btc = coin({ id: "bitcoin", symbol: "BTC", name: "Bitcoin", change24h: -8.7, marketCapChange24h: -8.7, marketCap: 1_080_000e6, volume24h: 90_000e6, change7d: -10.1 });
  const r = buildReason(
    input({
      coin: btc,
      keyed: true,
      insights: [{ title: "Significant ETF outflows, BTC drops 12%", postedAt: sec(NOW - 4.5 * H), relatedCoinIds: ["bitcoin"] }],
      headlines: [
        { title: "Is Bitcoin at Risk? Binance Addresses New Cryptography Concerns", url: "https://example.com/risk", source: "CoinGape", postedAt: sec(NOW - 1 * H), relatedCoinIds: ["bitcoin"], type: "news" },
        { title: "Bitcoin Crashes as AI and Quantum Security Fears Trigger Fresh Crypto Sell-Off", url: "https://example.com/crash", source: "CoinGape", postedAt: sec(NOW - 0.2 * H), relatedCoinIds: ["bitcoin"], type: "news" },
      ],
      categories: [],
      market: LIVE_MARKET,
    }),
  );
  assert.equal(r.source, "insight");
  assert.equal(r.text, "Significant ETF outflows, BTC drops 12%");
  assert.equal(r.meta, "12:00 UTC");
  assert.equal(r.also.label, "Also in the news");
  assert.equal(r.also.text, "Bitcoin Crashes as AI and Quantum Security Fears Trigger Fresh Crypto Sell-Off");
  assert.equal(r.also.href, "https://example.com/crash");
  assert.equal(r.also.meta, "CoinGape 16:18 UTC");
});

check("describesMove: same-direction words only", () => {
  assert.equal(describesMove("ZEC rises 13%", 14), true);
  assert.equal(describesMove("ZEC rises 13%", -4), false);
  assert.equal(describesMove("Aster Considers Quantum-Resistant Infrastructure Migration", -15.2), false);
  assert.equal(describesMove("Bitcoin Crashes as AI and Quantum Security Fears Trigger Fresh Crypto Sell-Off", -8.7), true);
  assert.equal(describesMove("Rally fades as token slides", 5), false);
  // The coin's own name and ticker are not move words: Pump.fun (PUMP) falling on its own insight.
  const pump = { name: "Pump.fun", symbol: "PUMP" };
  assert.equal(describesMove("Pump.fun introduces Block 0 fees, PUMP drops 4%", -4.1, pump), true);
  assert.equal(describesMove("Pump.fun introduces Block 0 fees, PUMP drops 4%", 4.1, pump), false);
  // Without the coin, "Pump.fun" alone is still not read as "pump".
  assert.equal(describesMove("Pump.fun volume drops 20%", -3), true);
});

check("b. headlines tagged for other coins don't count; untagged ones need a strict title match", () => {
  const other = { title: "Zcash and Monero diverge", relatedCoinIds: ["monero"] };
  assert.equal(tiedTo(other, coin()), false);
  assert.equal(tiedTo({ title: "Privacy coins rally; ZEC leads", relatedCoinIds: [] }, coin()), true);
  assert.equal(tiedTo({ title: "Bitcoin falls near $50K", relatedCoinIds: [] }, { id: "near", name: "NEAR Protocol", symbol: "NEAR" }), false);
  assert.equal(titleMentions("Bitcoin slides as quantum FUD spreads", { name: "Bitcoin", symbol: "BTC" }), true);
  assert.equal(titleMentions("Zecrey token unlock", { name: "Zcash", symbol: "ZEC" }), false);
});

check("b. a tag isn't enough: the headline must name the coin, and a one-word name needs crypto context (live BR tags, 3 Dec)", () => {
  const br = { id: "bedrock-token", name: "Bedrock", symbol: "BR" };
  // CoinGecko tagged these AWS stories bedrock-token.
  assert.equal(namesCoin("Perplexity Says AI Agent Failed to Steal Bedrock Keys", br), false);
  assert.equal(namesCoin("Amazon Bedrock spending surges as KeyBanc eyes 40% AWS growth", br), false);
  assert.equal(namesCoin("Amazon (AMZN) Stock Rises as AWS Brings OpenAI Models Into Customer Data Centers", br), false);
  assert.equal(namesCoin("Bedrock token slides after unlock", br), true);
  assert.equal(namesCoin("Restaking protocol Bedrock (BR) hit by exploit", br), true);
  assert.equal(namesCoin("Zcash Unveils Bonsai Quantum System, ZEC rises 13%", coin()), true);
  assert.equal(namesCoin("Aster CEO: May in future migrate part of Aster chain infrastructure", { name: "Aster", symbol: "ASTER" }), true);
  const r = buildReason(
    input({
      coin: coin({ id: "bedrock-token", symbol: "BR", name: "Bedrock", change24h: -12.8, marketCapChange24h: -12.8, marketCap: 92e6, volume24h: 9e6 }),
      keyed: true,
      insights: [],
      headlines: [{ title: "Perplexity Says AI Agent Failed to Steal Bedrock Keys", url: "https://example.com/b", source: "The Defiant", postedAt: sec(NOW - 22 * H), relatedCoinIds: ["bedrock-token"], type: "news" }],
      categories: [],
    }),
  );
  assert.notEqual(r.source, "headline");
});

/* ---------- c. Sector ---------- */

check("c. a sector move counts only without the coin itself, and names it", () => {
  const r = buildReason(input());
  assert.equal(r.source, "sector");
  // Quantum-Resistant is 86% Zcash; without it the rest rose about 13%.
  assert.match(r.text, /^Quantum-Resistant up 1[23]\.\d% as a group, excluding ZEC$/);
  assert.match(r.brief, /^Quantum-Resistant up 1[23]\.\d% in 24h without ZEC$/);
  assert.equal(r.meta, "CoinGecko category, 24h");
  // Rose while BTC fell: a checkable fact, not a cause.
  assert.ok(r.facts.includes("Rose while BTC fell 8.8% (24h)"), r.facts.join(" | "));
});

check("c. a shown coin that is most of what's left of the category is named as leading it (QRL in Quantum-Resistant, live 3 Dec)", () => {
  const qrl = coin({ id: "quantum-resistant-ledger", symbol: "QRL", name: "Quantum Resistant Ledger", change24h: 74.5, marketCapChange24h: 74.5, marketCap: 140e6, volume24h: 60e6 });
  const peers = [
    { id: "quantum-resistant-ledger", symbol: "QRL", marketCap: 140e6, categories: ["Quantum-Resistant"] },
    { id: "zcash", symbol: "ZEC", marketCap: 15_304e6, categories: ZEC_CATS },
  ];
  const r = buildReason(input({ coin: qrl, categories: ["Quantum-Resistant"], peers }));
  assert.equal(r.source, "sector");
  assert.match(r.text, /^Quantum-Resistant up 1[34]\.\d% as a group, excluding QRL, led by ZEC$/);
  assert.match(r.brief, /^Quantum-Resistant up 1[34]\.\d% in 24h without QRL, led by ZEC$/);
  // Without the peers, nothing is named.
  assert.doesNotMatch(buildReason(input({ coin: qrl, categories: ["Quantum-Resistant"] })).text, /led by/);
});

check("c. portfolios and broad categories are never a sector; a coin that is its category is skipped", () => {
  const m = sectorMove(coin(), ["Pantera Capital Portfolio", "Layer 1 (L1)"], MOVES, -8.8);
  assert.equal(m, null);
  const near = coin({ id: "near", symbol: "NEAR", name: "NEAR Protocol", change24h: 11.4, marketCapChange24h: 11.4, marketCap: 4_530e6 });
  // Data Availability is 87% NEAR and the rest fell: no sector story.
  assert.equal(sectorMove(near, ["Data Availability"], MOVES, -8.8), null);
  const whole = coin({ marketCap: 17_700e6 });
  assert.equal(sectorMove(whole, ["Quantum-Resistant"], MOVES, -8.8), null);
});

check("c. a category that only moved with the market isn't a sector move", () => {
  const rain = coin({ id: "rain", symbol: "RAIN", name: "Rain", change24h: -9.1, marketCapChange24h: -9.1, marketCap: 400e6, change7d: -24.9, volume24h: 18e6 });
  // Options fell about as much as BTC did, so the market explains it.
  assert.equal(sectorMove(rain, ["Options"], MOVES, -8.8), null);
  const r = buildReason(input({ coin: rain, categories: ["Options"] }));
  assert.equal(r.source, "market");
});

/* ---------- d. Market ---------- */

check("d. a coin falling with BTC reads as the market", () => {
  const lit = coin({ id: "lighter", symbol: "LIT", name: "Lighter", change24h: -10.7, marketCapChange24h: -10.7, marketCap: 626e6, change7d: 2.6, volume24h: 90e6 });
  const r = buildReason(input({ coin: lit, categories: [] }));
  assert.equal(r.source, "market");
  assert.equal(r.text, "Moved with the market: BTC −8.8% over the same 24h");
  assert.ok(r.facts.includes("Traded 14% of its market cap in 24h"), r.facts.join(" | "));
});

check("d. BTC is measured against the total crypto market cap", () => {
  const btc = coin({ id: "bitcoin", symbol: "BTC", name: "Bitcoin", change24h: -8.8, marketCapChange24h: -8.8, marketCap: 1_092_104e6, volume24h: 90_652e6, change7d: -10.1 });
  const r = buildReason(input({ coin: btc, categories: ["Layer 1 (L1)", "Proof of Work (PoW)"] }));
  assert.equal(r.source, "market");
  assert.equal(r.text, "Moved with the market: total crypto market cap −8.1% over the same 24h");
});

check("d. a move far beyond the benchmark isn't 'with the market'", () => {
  const big = coin({ id: "ritual", symbol: "RITUAL", name: "Ritual", change24h: -25, marketCapChange24h: -25, marketCap: 367e6, change7d: 680.8, volume24h: 24e6 });
  const ev = evidenceFor(input({ coin: big, categories: [] }));
  assert.equal(ev.length, 0);
  const r = buildReason(input({ coin: big, categories: [] }));
  assert.equal(r.source, "none");
  assert.ok(r.facts.includes("Still up 681% over 7d"), r.facts.join(" | "));
});

/* ---------- e. Facts ---------- */

check("e. a new all-time high in the window is a fact", () => {
  const ath = coin({ id: "x", symbol: "XYZ", name: "Xyz Chain", change24h: 20, marketCapChange24h: 20, athDate: NOW - 5 * H, marketCap: 1_000e6, volume24h: 50e6 });
  const r = buildReason(input({ coin: ath, categories: [], market: { btc24h: 0.5, total24h: 0.4 } }));
  assert.equal(r.source, "none");
  assert.equal(r.facts[0], "Set a new all-time high in the last 24h");
  assert.equal(r.facts.length, 2);
});

check("e. heavy trading reads as a multiple of market cap", () => {
  const strk = coin({ id: "starknet", symbol: "STRK", name: "Starknet", change24h: 38.7, marketCapChange24h: 38.7, marketCap: 285e6, volume24h: 310e6, change7d: 26.3 });
  const r = buildReason(input({ coin: strk, categories: ["Rollup"] }));
  assert.equal(r.source, "none");
  assert.deepEqual(r.facts, ["Rose while BTC fell 8.8% (24h)", "Traded 1.1x its market cap in 24h"]);
});

/* ---------- f. Nothing explains it ---------- */

check("f. keyless, with sector data: says only sector and market were checked, and 'found', never 'none'", () => {
  const r = buildReason(input({ coin: coin({ categories: [] }), categories: [], market: { btc24h: 1, total24h: 1 } }));
  assert.equal(r.source, "none");
  assert.equal(r.text, "No catalyst found in sector or market data");
  assert.equal(r.meta, "");
});

check("f. keyed, everything checked: no catalyst found in CoinGecko's data", () => {
  const r = buildReason(input({ keyed: true, insights: [], headlines: [], categories: [], market: { btc24h: 1, total24h: 1 } }));
  assert.equal(r.text, "No catalyst found in CoinGecko's data");
});

check("f. failures are named, never read as a fact; the wording follows all three checks", () => {
  const r = buildReason(input({ keyed: true, insights: null, headlines: null, categories: null, market: { btc24h: 1, total24h: 1 } }));
  assert.equal(r.text, "No catalyst found in market data");
  assert.equal(r.meta, "Headlines and sector data didn't load");
  const s = buildReason(input({ categoryMoves: null, market: { btc24h: 1, total24h: 1 } }));
  assert.equal(s.text, "No catalyst found in market data");
  assert.equal(s.meta, "Sector data didn't load");
  // BTC with /global and the categories both missing: nothing was checked, and it says so.
  const btc = coin({ id: "bitcoin", symbol: "BTC", name: "Bitcoin", change24h: -8.7, marketCapChange24h: -8.7, marketCap: 1_080_000e6 });
  const b = buildReason(input({ coin: btc, categories: null, market: { btc24h: -8.7, total24h: null } }));
  assert.equal(b.text, "Couldn't check for a catalyst");
  assert.equal(b.meta, "Sector data and market data didn't load");
  // The short form keeps a checkable fact about the coin itself.
  assert.equal(b.brief, "Couldn't check for a catalyst; still up 27.8% over 7d");
  const k = buildReason(input({ coin: btc, keyed: true, insights: [], headlines: [], categories: null, market: { btc24h: -8.7, total24h: null } }));
  assert.equal(k.text, "No catalyst found in news data");
  assert.equal(k.meta, "Sector data and market data didn't load");
});

check("f. never mentions X, Twitter or FUD on its own", () => {
  for (const c of [coin(), coin({ change24h: -12, marketCapChange24h: -12 })]) {
    const r = buildReason(input({ coin: c }));
    assert.doesNotMatch([r.text, r.meta, ...r.facts].join(" "), /twitter|\bX\b|fud/i);
  }
});

check("flat: a major that barely moved is little changed", () => {
  const sol = coin({ id: "solana", symbol: "SOL", name: "Solana", change24h: 0.4, marketCapChange24h: 0.4, change7d: -3, marketCap: 80_000e6, volume24h: 4_000e6 });
  const r = buildReason(input({ coin: sol, categories: [], market: { btc24h: 0.6, total24h: 0.5 } }));
  assert.equal(r.source, "flat");
  assert.equal(r.text, "Little changed over 24h");
  assert.equal(r.facts.length, 1);
});

/* ---------- Which coins count ---------- */

check("exclusions: lists, names, pegs, thin volume; real coins stay", () => {
  const listed = new Set(["tether"]);
  const base = { price: 2, change24h: 10, change7d: 5, volume24h: 10e6 };
  assert.equal(excludeWhy({ id: "tether", symbol: "USDT", name: "Tether", ...base }, listed), "category");
  assert.equal(excludeWhy({ id: "a", symbol: "SOXLB", name: "Semicon Bull 3X ETF (bStocks Tokenized ETF)", ...base }, null), "name");
  assert.equal(excludeWhy({ id: "b", symbol: "WSTETH", name: "Lido wstETH", ...base }, null), "name");
  assert.equal(excludeWhy({ id: "c", symbol: "XAUT", name: "Tether Gold", ...base }, null), "name");
  assert.equal(excludeWhy({ id: "d", symbol: "ABC", name: "Some Dollar", price: 1.001, change24h: 0.1, change7d: 0.2, volume24h: 10e6 }, null), "pegged");
  assert.equal(excludeWhy({ id: "e", symbol: "QRL", name: "Quantum Resistant Ledger", ...base, volume24h: 200e3 }, null), "thin");
  assert.equal(excludeWhy({ id: "solv", symbol: "SOLV", name: "Solv Protocol", ...base }, null), null);
  assert.equal(excludeWhy({ id: "vaulta", symbol: "A", name: "Vaulta", ...base }, null), null);
});

check("picks: majors always, then the biggest movers, majors not repeated", () => {
  const mk = (id, ch) => ({ id, symbol: id.toUpperCase(), name: id, price: 5, change24h: ch, change7d: 0, volume24h: 10e6 });
  const coins = [mk("bitcoin", -8.8), mk("ethereum", -6), mk("solana", 4), mk("a", 30), mk("b", 12), mk("c", -20), mk("d", -1), mk("usd-coin", 0.1)];
  const p = pickMovers(coins, { listed: null, majors: ["bitcoin", "ethereum", "solana"], count: 2 });
  assert.deepEqual(p.majors.map((c) => c.id), ["bitcoin", "ethereum", "solana"]);
  assert.deepEqual(p.gainers.map((c) => c.id), ["a", "b"]);
  assert.deepEqual(p.losers.map((c) => c.id), ["c", "d"]);
});

/* ---------- Themes ---------- */

check("theme: a keyword in 2+ titles and a category named for it, credited to coins in that category (live gainers, 3 Dec)", () => {
  const row = (id, symbol, name, source, text, categories, also = null) => ({ id, symbol, name, categories, reason: { source, text, also } });
  const qr = ["Quantum-Resistant", "Layer 1 (L1)", "Coinbase 50 Index"];
  const rows = [
    row("quantum-resistant-ledger", "QRL", "Quantum Resistant Ledger", "insight", "NSA's Call for Quantum-Safe Cryptography relevant to QRL, QRL surges 71%", qr),
    row("starknet", "STRK", "Starknet", "insight", "Starknet token jumps, STRK jumps 50%", ["Rollup", "Quantum-Resistant"]),
    row("algorand", "ALGO", "Algorand", "insight", "Algorand 2.0 post-quantum security launch, ALGO surges 34%", qr),
    row("zcash", "ZEC", "Zcash", "insight", "Zcash Unveils Bonsai Quantum System, ZEC rises 13%", ["Privacy Coins", ...qr]),
    row("near", "NEAR", "NEAR Protocol", "none", "No catalyst found in CoinGecko's data", ["Data Availability"], { text: "NEAR Protocol Releases SHIELD Black Liquidity Report" }),
    row("beldex", "BDX", "Beldex", "none", "No catalyst found in CoinGecko's data", ["Privacy Coins"]),
  ];
  const t = moverTheme(rows, "gainers");
  // "Quantum" ties the Quantum-Resistant category at 4 and wins as a word in 2+ titles; QRL's own name doesn't count for its own title.
  assert.equal(t.label, "Quantum");
  assert.equal(t.count, 4);
  assert.deepEqual(t.ids, ["quantum-resistant-ledger", "starknet", "algorand", "zcash"]);
  assert.match(t.detail, /^4 of the 6 gainers shown \(QRL, STRK, ALGO, ZEC\): 2 with .quantum. in a CoinGecko insight or headline title shown, 2 in a CoinGecko category named for it \(Quantum-Resistant\)\. A count of what's shown here, not a cause\.$/);
});

check("theme: filler words, two-coin categories, umbrellas and listings never make a theme (live losers, 3 Dec)", () => {
  const row = (id, symbol, name, source, text, categories, also = null) => ({ id, symbol, name, categories, reason: { source, text, also } });
  // "Significant" leads many insight titles; it is filler, not a story.
  const sig = [
    row("a", "AAA", "Aaa", "insight", "Significant ETF outflows, AAA drops 12%", []),
    row("b", "BBB", "Bbb", "insight", "Significant Token Unlock, BBB slides 9%", []),
    row("c", "CCC", "Ccc", "market", "Fell with the market", [], { text: "Significant EVAA Transfer to Binance" }),
  ];
  assert.equal(moverTheme(sig, "losers"), null);
  // DeFi matches nearly every day: never a theme, even with 3 members.
  const defi = ["a", "b", "c"].map((id) => row(id, id.toUpperCase().repeat(3), id, "market", "Fell with the market", ["Decentralized Finance (DeFi)"]));
  assert.equal(moverTheme(defi, "losers", { dir: -1, moves: [{ id: "decentralized-finance-defi", name: "Decentralized Finance (DeFi)", marketCap: 80e9, change24h: -14 }], btc24h: -8.7 }), null);
  // Two members is not enough for a category.
  const two = [row("a", "AAA", "Aaa", "market", "x", ["Options"]), row("b", "BBB", "Bbb", "none", "y", ["Options"]), row("c", "CCC", "Ccc", "none", "z", [])];
  assert.equal(moverTheme(two, "losers"), null);
  // Listings and indexes never make a theme.
  const idx = ["a", "b", "c"].map((id) => row(id, id.toUpperCase().repeat(3), id, "market", "x", ["Coinbase 50 Index"]));
  assert.equal(moverTheme(idx, "losers"), null);
});

check("theme: a category of 3+ that itself moved the lane's way and beat BTC is a theme; one that only moved with BTC isn't", () => {
  const row = (id, symbol, categories) => ({ id, symbol, name: id, categories, reason: { source: "market", text: "Fell with the market", also: null } });
  const rows = [row("a", "AAA", ["Options"]), row("b", "BBB", ["Options"]), row("c", "CCC", ["Options"]), row("d", "DDD", [])];
  const ctx = (change24h) => ({ dir: -1, moves: [{ id: "decentralized-options", name: "Options", marketCap: 1_795e6, change24h }], btc24h: -8.7 });
  const t = moverTheme(rows, "losers", ctx(-15));
  assert.equal(t.label, "Options");
  assert.equal(t.detail, "3 of the 4 losers shown (AAA, BBB, CCC) are in CoinGecko's Options category. A count of what's shown here, not a cause.");
  assert.equal(moverTheme(rows, "losers", ctx(-9.5)), null);
  assert.equal(moverTheme(rows, "losers"), null);
});

/* ---------- Lane presentation ---------- */

check("lane scale: rounded max, log only when #01 is more than 3x #02, positions and label from the lane's own figures", () => {
  assert.deepEqual(laneScale([52.6, 43.1, 24.7, 17.6, 17.3, 10.1]), { max: 60, log: false });
  assert.deepEqual(laneScale([-35.5, -16, -14.4, -14, -11.4, -11.2]), { max: 40, log: false });
  assert.equal(laneScale([7.2]).max, 10);
  assert.equal(laneScale([100, 90]).max, 100);
  assert.equal(laneScale([499, 300]).max, 500);
  assert.deepEqual(laneScale([1318, 42.1, 30, 20, 15, 14.8]), { max: 1400, log: true });
  assert.equal(laneScale([30, 10]).log, false); // exactly 3x stays linear
  assert.equal(laneScale([null, null]), null);
  const lin = { max: 60, log: false };
  assert.equal(scalePos(30, lin), 50);
  assert.equal(scalePos(-60, lin), 100);
  assert.equal(scalePos(90, lin), 100); // clamped
  const log = { max: 1400, log: true };
  assert.ok(scalePos(14.8, log) > 35, "on a log scale #06 stays clear of 0");
  assert.equal(scalePos(1400, log), 100);
  assert.deepEqual(scaleTicks(lin).majors, [0, 25, 50, 75, 100]);
  assert.equal(scaleTicks(lin).minors.length, 16);
  assert.deepEqual(scaleTicks(log).majors, [0, 9.6, 33.1, 63.7, 95.4, 100]);
  assert.equal(scaleLabel("gainer", [1318, 42.1, 30, 20, 15, 14.8], log), "Top gainer +1,318%; others +14.8% to +42.1%; log scale to 1,400%");
  assert.equal(scaleLabel("loser", [-35.5, -16, -11.2], { max: 40, log: false }), "Top loser −35.5%; others −11.2% to −16.0%; linear scale to 40%");
});

check("lane lines: a lane never prints the same reason twice; repeats print the card's own facts, and #01's short market form defers to the head", () => {
  const market = (facts) => ({ source: "market", text: "Fell with the market: BTC −9.0% (24h)", brief: "Fell with the market", facts });
  const insight = { source: "insight", text: "Upbit lists Ritual, RITUAL falls 42%", brief: "Upbit lists Ritual, RITUAL falls 42%", facts: ["Still up 530% over 7d", "Traded 4.4% of its market cap in 24h"] };
  const lines = laneLines(
    [insight, market(["Traded 9% of its market cap in 24h", "Down 3.1% over 7d"]), market(["Traded 23% of its market cap in 24h", "Down 2.6% over 7d"]), market(["Down 12.0% over 7d"]), market([])],
    { btcInHead: true },
  );
  assert.equal(lines[0].text, "Upbit lists Ritual, RITUAL falls 42%");
  assert.equal(lines[1].text, "Fell with the market");
  assert.equal(lines[1].standsFor, null);
  assert.equal(lines[2].text, "Traded 23% of its market cap in 24h; down 2.6% over 7d");
  assert.equal(lines[2].standsFor, "Fell with the market");
  assert.deepEqual(lines[3].facts, ["Down 12.0% over 7d"]);
  // Nothing unprinted left: the words stay rather than print nothing.
  assert.equal(lines[4].text, "Fell with the market");
  // #01 with a market reason prints the short form when the head carries BTC, and the full one when it doesn't.
  assert.equal(laneLines([market([])], { btcInHead: true })[0].text, "Fell with the market");
  assert.equal(laneLines([market([])], { btcInHead: false })[0].text, "Fell with the market: BTC −9.0% (24h)");
  // A fact #01 already printed (the same rise against BTC) is never a later card's stand-in.
  const none = (brief, facts) => ({ source: "none", text: "No catalyst found in CoinGecko's data", brief, facts });
  const l2 = laneLines(
    [none("No catalyst found; rose while BTC fell 8.7% (24h)", ["Rose while BTC fell 8.7% (24h)"]), none("No catalyst found in CoinGecko's data", []), none("No catalyst found in CoinGecko's data", ["Rose while BTC fell 8.7% (24h)", "Up 6.2% over 7d"])],
    { btcInHead: false },
  );
  assert.equal(l2[2].text, "Up 6.2% over 7d");
});

check("lane marks: fact kinds, the 7d chip from 12 points, day ticks from 150 points, the #01 lead sentence", () => {
  assert.equal(factKind("Total crypto market cap −8.2% in the same 24h"), "total");
  assert.equal(factKind("BTC −9.0% in the same 24h"), "btc");
  assert.equal(factKind("Traded 1.2x its market cap in 24h"), "turnover");
  assert.equal(factKind("Still up 530% over 7d"), "week");
  assert.equal(factKind("Down 4.0% over 7d"), "week");
  assert.equal(factKind("Rose while BTC fell 9.0% (24h)"), "other");
  assert.equal(weekChange([1, 2, 3]), null);
  assert.equal(Math.round(weekChange(Array.from({ length: 12 }, (_, i) => 100 + i * 10))), 110);
  assert.deepEqual(dayTicks(149), []);
  const t = dayTicks(169);
  assert.equal(t.length, 8);
  assert.deepEqual([t[0], t[t.length - 1]], [0, 168]);
  assert.equal(leadLine({ symbol: "QRL", change24h: 74.52 }), "QRL is up 74.5% in 24 hours.");
  assert.equal(leadLine({ symbol: "RITUAL", change24h: -135.4 }), "RITUAL is down 135% in 24 hours.");
  assert.equal(leadLine({ symbol: "X", change24h: null }), "");
});

console.log(`\n${passed} checks passed${process.exitCode ? ", some FAILED" : ""}`);
