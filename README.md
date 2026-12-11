# Scope

**Scope explains Solana tokens and wallets for traders who live in the long tail.** Paste a mint, a wallet or a `.sol` name and Scope tells you what moved the price and whether the cause was onchain or just the market, who holds the supply, what could go wrong, and what the wallets kolscan.io attributes to key opinion leaders (KOLs) are buying. Every figure comes from CoinGecko's onchain data, GeckoTerminal or a direct Solana RPC read. Each one carries its window and source. When a check can't be done, Scope says so instead of leaving a blank that looks like a pass. Token pages unfurl as a Solana Blink.

**Live demo: https://tell-sigma.vercel.app**

**Repository: https://github.com/dkim001/scope-solana**

**Demo video:** _link added at submission_

Built for Long Tail, the CoinGecko API x Superteam hackathon on Solana (Analytics track).

| Solana home | Token analytics |
|---|---|
| ![Solana home](docs/screenshots/v51/solana-1440.png) | ![Token page for Bonk](docs/screenshots/v51/token-bonk-1440.png) |
| **KOL wallets** | **Token page on a phone** |
| ![KOLs page](docs/screenshots/v51/kols-1440.png) | ![Token page at 390px](docs/screenshots/mobile/token-bonk-390.png) |

## What's on each page

| Page | What it does |
|---|---|
| `/` Solana | Today's market in one sentence, highlight cards, why tokens moved, trending pools, "trenches" (new and graduating tokens that passed a liquidity and volume bar), KOL flow, and upcoming macro events. |
| `/scanner` | A live pool scanner with three columns: new pools, bonding curves close to graduating, and tokens that just graduated. Each pool is screened for likely-rug signals. It polls about every 15 seconds while the tab is open. |
| `/markets` | All of crypto: a top-100 heat map, the majors, biggest movers and why they moved, sector moves, trending searches, Hyperliquid perps (funding, open interest), and the macro calendar. |
| `/kols` | Trades by 81 Solana wallets that kolscan.io attributes to KOLs, over the last 24 hours: what they're buying, a leaderboard of the wallets and a feed of their trades. |
| `/t/{mint}` | The token analytics page: a chart with catalysts pinned to it, a "why it moved" read compared against SOL, safety checks (mint and freeze authority, Token-2022 extensions, concentration, GeckoTerminal score), top holders and their profitability, trading zones, pools, KOLs in the token, and a share sheet. |
| `/w/{wallet}` | A wallet dossier, linked from the KOLs page: holdings, what moved in the last 24 hours, trades and PnL, with how each figure was priced. `/w` redirects to `/kols`. |
| `/api/actions/token/{mint}` | A read-only Solana Action (Blink) for any token, registered in `/actions.json`. |
| `/api/card/{mint}` | The token's share image (PNG), also used as its Open Graph and X card. |

The search box (press <kbd>⌘K</kbd>) takes a mint, a wallet, a pool or a `.sol` name and works out which one you pasted. The watchlist is stored in your browser.

## Quick start

You need Node.js 20.9 or newer (Next.js 16 requires it).

```bash
git clone <this repo> && cd <repo>      # the Next.js app is at the repo root
npm install
cp .env.example .env.local              # then fill in the values below
npm run dev                             # http://localhost:3000
```

Try `/t/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` (Bonk) and `/kols`. For a production build, run `npm run build && npm start`.

### Environment variables

| Variable | Needed? | What it's for |
|---|---|---|
| `COINGECKO_API_KEY` | Strongly recommended | A CoinGecko API key. The Analyst key from the hackathon unlocks everything; see the plan table below. It's read on the server only and never reaches the browser. |
| `COINGECKO_PLAN` | With a key | `pro` for any paid key (Analyst, Lite, Pro), which uses `pro-api.coingecko.com`. `demo` for a free Demo key, which uses `api.coingecko.com`. |
| `SOLANA_RPC_URL` | Recommended | Any Solana mainnet RPC (a free Helius key is plenty). Without one, the app falls back to the public RPC, which rate-limits holder lookups. |
| `NEXT_PUBLIC_SITE_URL` | In production | The public origin used for absolute links in Blinks and share cards, e.g. `https://tell-sigma.vercel.app`. On Vercel it falls back to the production URL; locally it falls back to the request host. |
| `CG_DEV_CACHE` | Optional, development only | Set it to `1` to cache CoinGecko responses on disk in `.cache/cg` while you work. It never runs in production. |
| `CG_DEV_CACHE_TTL` | Optional | How long the disk cache keeps a response, in milliseconds. The default is 1800000 (30 minutes). |

## How CoinGecko API is used

CoinGecko is the main data source. All calls go through one server-side client (`src/lib/cg/client.ts`), which picks the host from the plan, sends the key header, applies a 7-second timeout and retries once after a 429.

**Onchain (GeckoTerminal) endpoints, under `/onchain/networks/solana`:**

| Endpoint family | Used for |
|---|---|
| `/tokens/{mint}`, `/tokens/{mint}/info`, `/tokens/multi/{mints}` | Token header, holder count, mint and freeze authority as CoinGecko reports them, developer holdings, GeckoTerminal score, launchpad status, watchlist and KOL quotes |
| `/tokens/{mint}/pools`, `/pools/{pool}`, `/pools/multi/{pools}` | Liquidity, pool age, volume breakdown, the exit-impact estimate |
| `/tokens/{mint}/ohlcv/{tf}`, `/pools/{pool}/ohlcv/{tf}` | The chart and performance strip (token-level candles on Analyst, the main pool's candles otherwise) |
| `/tokens/{mint}/trades`, `/pools/{pool}/trades`, `/tokens/{mint}/trades/range` | Whale, developer and top-holder flow; buyers against sellers |
| `/tokens/{mint}/top_holders` (with PnL details), `/tokens/{mint}/top_traders`, `/tokens/{mint}/holders_chart` | Holder profitability, break-even levels, holder surges |
| `/pools/{pool}/liquidity_events` | Liquidity added or pulled, shown as catalysts |
| `/trending_pools`, `/new_pools`, `/pools`, `/pools/megafilter`, `/search/pools`, `/categories` | Home page trending and trenches, the scanner, search, narratives |
| `/wallets/{wallet}/trades`, `/wallets/{wallet}/pnl`, `/wallets/{wallet}/balances` | The KOL sweep and the wallet dossier |

**Core endpoints:** `/coins/markets`, `/coins/{id}`, `/coins/{id}/market_chart`, `/coins/{id}/ohlc` and `/ohlc/range`, `/coins/list` (mint to coin ID mapping), `/coins/categories`, `/simple/price`, `/search`, `/search/trending`, `/global`, `/news` and `/insights`. These power the Markets page, the SOL comparison ("was it the token or the market?"), CoinGecko rank, sector moves, and the headlines next to a move.

**What each plan unlocks:**

| Plan | What works |
|---|---|
| Analyst (`COINGECKO_PLAN=pro`) | Everything above, including top holders with PnL, top traders, token-level trades and candles, holder history, liquidity events, wallet PnL and trades (the KOLs page and wallet dossier), megafilter, news and insights. |
| Demo (`COINGECKO_PLAN=demo`) | Token, pool, trending and new-pool data, pool candles, search and the core market endpoints. Analyst-only panels say they need an Analyst key; they don't break or show placeholders. |
| No key | Falls back to the public GeckoTerminal API (`api.geckoterminal.com`), which allows only a few calls a minute. |

**Caching:** data loaders run inside Next.js 16 `"use cache"` scopes with `cacheLife` lifetimes that match how fast the data changes: 30 seconds to a few minutes for prices, pools and trades, hours or days for coin lists and categories. Repeat views are served from the cache, which keeps a busy demo inside the rate limit. The KOL page reads one shared sweep of all 81 wallets, cached for up to 15 minutes. A sweep that only partly loaded is retried sooner. The scanner's columns are cached for only 15 to 30 seconds and skip the development disk cache, so its "updated" time stays honest.

## How Solana is used

- **Onchain market data** comes through CoinGecko's onchain API (GeckoTerminal): Solana DEX pools, trades, candles, holders and wallets, as listed above.
- **Direct Solana RPC reads** (`src/lib/solana/rpc.ts`), for things CoinGecko doesn't cover or that are safer read first-hand:
  - Mint account (`getAccountInfo`, jsonParsed): supply, mint authority, freeze authority and **Token-2022 extensions** (permanent delegate, transfer hook, transfer fee, pausable).
  - Largest holders (`getTokenLargestAccounts` + `getMultipleAccounts`): each token account is resolved to its owner. Program-owned (off-curve) owners, such as pool vaults, bonding curves and lockers, are detected and left out of the concentration and exit-impact figures.
  - Wallet balances (`getTokenAccountsByOwner` across both token programs, plus `getBalance`), and signatures and transactions linked as proof.
  - `.sol` names: Solana Name Service accounts are derived and read directly.
- **Wallet analytics:** the wallet dossier and the KOLs page turn CoinGecko's onchain wallet trades and PnL into holdings, 24-hour moves and per-token results.
- **Solana Action (Blink):** `/actions.json` maps `/t/{mint}` to `/api/actions/token/{mint}`. A GET returns an Action with the share card as its icon, the token's headline as its title and its read as its description. The single "Open full read" button is an `external-link` action, so a POST returns the token page URL. It's read-only: nothing is ever signed. Responses carry the Actions CORS headers, `X-Action-Version: 2.4` and the Solana mainnet blockchain ID. Paste a token link into [dial.to](https://dial.to) to preview it.
- Every wallet and transaction links to Solscan, and every pool to GeckoTerminal.

## Data sources and attribution

- **[CoinGecko API](https://www.coingecko.com/en/api):** market, coin and onchain data. Credited on every page as "Data by CoinGecko API".
- **[GeckoTerminal](https://www.geckoterminal.com):** onchain DEX data (pools, trades, candles, holders). Credited as "On-chain data provided by GeckoTerminal".
- **[Hyperliquid](https://hyperliquid.xyz):** perps funding, open interest and volume from its public info API. Shown as "Perps data from Hyperliquid" and never mixed into CoinGecko figures.
- **[kolscan.io](https://kolscan.io):** the KOL wallet list is a dated snapshot of its public leaderboard (name, wallet, X handle), taken on 3 December 2026 and credited with that date. The trades themselves come from CoinGecko.
- **Solana mainnet RPC:** mint accounts, holders and balances. **Solscan:** links to transactions and wallets.
- **BLS, BEA and the Federal Reserve:** the macro calendar, entered by hand from their official schedules, with sources.
- **[TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/):** price charts.

## Limitations

- Holder profitability covers the largest holders CoinGecko reports (pools, programs and exchanges removed). Tokens received by transfer have no entry price, so they count as unknown, never as zero-cost. When too little supply has a known entry price, Scope says so instead of showing a number.
- Catalysts are correlations in time, not proof of intent. Wording stays factual ("sold while you were buying"). A move with no onchain cause is labelled unexplained.
- Exit impact is a constant-product estimate across combined liquidity, so read it as an order of magnitude.
- KOL attribution is kolscan.io's, not Scope's. The list is a snapshot and doesn't update live.
- The macro calendar only lists events whose official schedule has been published. Token unlocks aren't covered.
- The watchlist lives in your browser. There is no account or database.

## Stack

Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4, TradingView Lightweight Charts v5 with a custom annotation overlay, `@solana/kit` and `next/og` for share images.

## License

MIT for the code in this repository. The data shown belongs to its providers (CoinGecko, GeckoTerminal, Hyperliquid, kolscan.io) and is used under their terms.
