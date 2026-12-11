# Submission audit: Scope

An audit of Scope against the Long Tail rubric (CoinGecko API x Superteam, Analytics track), checked on 5 December 2026 against the live site and the local dev server.

## Rubric audit

### 1. Usefulness: a real problem for a specific user

**What meets it.** The user is a Solana trader in long-tail and memecoin tokens. Their problem: a token moves 15% and they can't tell whether it was a whale, the developer, liquidity being pulled, or just SOL. They also can't tell whether the token is safe to hold. Scope answers both on one page:
- "Why it moved": the move is set against SOL ("SOL moved −6.1% over the same day, which points to the market rather than the token") and against onchain catalysts. A move with no visible cause is labelled as unexplained instead of guessed at.
- Safety checks, each with its own verdict and source: mint and freeze authority, Token-2022 extensions, top-10 concentration with pools removed, and GeckoTerminal score.
- What KOL wallets are buying. A click opens any wallet as a dossier.

**Evidence.** `/t/{mint}` (the "Why it moved" column and the Safety rail), `/kols`, `/w/{wallet}`.

**Gaps.** There are no alerts or notifications; it's a pull tool. The KOL list is a dated snapshot.

### 2. CoinGecko data at work

**What meets it.** 37 endpoints (24 onchain, 13 core) are listed in the README under "How CoinGecko API is used". They include the Analyst-only ones that make the insight possible: `top_holders` with PnL details, `top_traders`, `holders_chart`, `liquidity_events`, token-level `trades` and `ohlcv`, wallet `trades`/`pnl`/`balances`, `pools/megafilter`, `news` and `insights`. On a Demo key or no key, those panels say they need an Analyst key; they don't fake a value.

**Evidence.** `src/lib/cg/*.ts`. Every page footer says "Data by CoinGecko API" and "On-chain data provided by GeckoTerminal", and charts carry source captions ("Hourly closes, GeckoTerminal").

**Gaps.** None in the code. In the video, show at least one Analyst-only feature (holder profitability, the KOL sweep or the wallet dossier) and name the endpoint.

### 3. Execution: works end to end and runs from the README

**What meets it.**
- The live demo responds: `https://tell-sigma.vercel.app/kols` returned 200, and the live Blink returned a full Action for Bonk.
- The README quick start is four commands. `.env.example` lists every variable the code reads.
- Failures are worded as failures; there are no fake values or empty placeholders.

**Evidence.** The Blink checks below.

**Gaps.**
- None open: the build passes, the internal `/lab` pages are removed and an MIT LICENSE is in the repo.

### 4. Solana integration

**What meets it.**
- Onchain data comes through CoinGecko onchain/GeckoTerminal.
- Direct RPC reads: the mint account (authorities, Token-2022 extensions), the largest holders resolved to their owners, with program-owned vaults and bonding curves detected and excluded, wallet balances across both token programs, and `.sol` names.
- A read-only Solana Action at `/api/actions/token/{mint}`, registered in `/actions.json`, with spec 2.4 headers.

**Evidence.** `src/lib/solana/rpc.ts`, `src/app/actions.json/route.ts`, `src/app/api/actions/token/[address]/route.ts`.

**Blink check (local dev server, 5 December 2026):**
- `GET /actions.json`: 200. It has CORS headers, `x-action-version: 2.4` and `x-blockchain-ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`. Its rules map `/t/*` to `/api/actions/token/*`.
- `GET /api/actions/token/DezX…B263` (Bonk): 200, with the type, icon (the OG PNG, which returned 200 image/png), title, description, label and one `external-link` action.
- `OPTIONS`: 200, with headers. `POST`: 200, returning `{"type":"external-link","externalLink":".../t/DezX…B263"}`.
- An invalid address returns 400: "That isn't a Solana token address."
- The production `actions.json` and Bonk Action also return 200.

**Gaps.**
- The Action is read-only and never asks for a signature. That's honest for an analytics product, but it's the lightest form of Blink.
- To unfurl as a Blink on X, the Action may need to be registered in Dialect's Actions registry. Previewing at dial.to works without it.

### 5. Design and demo

**What meets it.** A dense, terminal-style desk layout. Every page has its own layout, and there are phone layouts at 390px (`docs/screenshots/mobile`). Share cards are built around each token's most share-worthy fact. There are four screenshots in the README.

**Gaps.** The video isn't recorded yet; the script is in `docs/DEMO.md`. The v51 screenshots still show a "Wallets" tab that the nav no longer has, so retake them if there's time.

### Track lens: original, accurate, shareable

- **Original.** Moves are set against SOL and onchain catalysts, and unexplained moves are labelled as such. Holder profitability is given as a range with its coverage stated. KOL flows sit inside the token page.
- **Accurate.** Every figure names its window and source. Checks that couldn't run say "Can't check". Catalysts are worded as timing, not intent.
- **Shareable.** Each token gets a share card (`/api/card/{mint}` and Open Graph), a Blink and a share sheet.

## Submission checklist

| Requirement | Status |
|---|---|
| README with setup a judge can run | Done |
| README sections "How CoinGecko API is used" and "How Solana is used" | Done (exact titles) |
| `.env.example` with every variable, no secrets | Done |
| 2 to 4 screenshots in the README | Done (4). Retake optional; see above |
| CoinGecko attribution next to data | Done (footer on every page, plus chart source captions) |
| Live demo link | Done: https://tell-sigma.vercel.app (200 on 5 Dec). **You:** confirm Vercel has `COINGECKO_API_KEY`, `COINGECKO_PLAN=pro` and `NEXT_PUBLIC_SITE_URL=https://tell-sigma.vercel.app`, and redeploy after the final changes |
| Public GitHub repo | **You must do it.** `web/` has a local git repo with no remote. Create a public GitHub repo, push `web/` as the repo root, and check that `.env.local` isn't in it (`.gitignore` already excludes `.env*` except `.env.example`) |
| LICENSE file | Done (MIT) |
| Demo video, 3 minutes or less | **You must do it.** Record it from `docs/DEMO.md`, upload it (YouTube unlisted or Loom), and add the link to the README under the live demo line |
| Final checks | Done: lint, typecheck, both data checks and `next build` pass; `src/app/lab/` removed (6 Dec) |
| Submission form | **You must do it.** Submit the repo link, live link and video link |
