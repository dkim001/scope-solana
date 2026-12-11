import "server-only";
import { address, isOffCurveAddress } from "@solana/kit";

/**
 * Direct Solana reads. These run against any RPC; set SOLANA_RPC_URL to a
 * Helius (free tier is fine) or similar endpoint, because the public mainnet RPC
 * rate-limits getTokenLargestAccounts heavily.
 */

const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
export const HAS_RPC = !!process.env.SOLANA_RPC_URL;

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    // Never let one slow RPC call stall a cached data load (see cg/client.ts).
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`RPC ${method} HTTP ${res.status}`);
  const json = (await res.json()) as { result?: T; error?: { code: number; message: string } };
  if (json.error) throw new Error(`RPC ${method}: ${json.error.message}`);
  return json.result as T;
}

type ParsedAccount<T> = {
  data: { parsed: { info: T; type: string }; program: string };
  owner: string;
  lamports: number;
  executable: boolean;
};

/** Account header only (requested with a zero-length dataSlice). */
type BareAccount = { owner: string; executable: boolean; lamports: number };

const offCurve = (a: string): boolean => {
  try {
    return isOffCurveAddress(address(a));
  } catch {
    return false;
  }
};

/* ---------- Mint facts and Token-2022 extensions ---------- */

type MintExtension = { extension: string; state?: Record<string, unknown> };

type MintInfo = {
  decimals: number;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isInitialized: boolean;
  extensions?: MintExtension[];
};

export type MintFacts = {
  program: "spl-token" | "token-2022";
  decimals: number;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** Token-2022 extensions that change holder risk, in plain terms. One entry per extension. */
  riskyExtensions: { name: string; plain: string; severity: "high" | "medium" }[];
  extensions: string[];
};

type RiskyExtension = MintFacts["riskyExtensions"][number];
type UiTransferFee = { epoch?: number; maximumFee?: number | string; transferFeeBasisPoints?: number };

/** Token-2022 caps a transfer fee at 10,000 basis points (100%). */
const MAX_FEE_BPS = 10_000;

const feePct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

/** Basis points actually charged by one fee setting: a fee with a zero maximum charges nothing. */
const chargedBps = (f: UiTransferFee | undefined): number => {
  const bps = Number(f?.transferFeeBasisPoints ?? 0);
  const max = Number(f?.maximumFee ?? 0);
  return bps > 0 && max > 0 ? Math.min(bps, MAX_FEE_BPS) : 0;
};

function assessTransferFee(s: Record<string, unknown>, epoch: number | null): RiskyExtension | null {
  const older = s.olderTransferFee as UiTransferFee | undefined;
  const newer = s.newerTransferFee as UiTransferFee | undefined;
  const authority = typeof s.transferFeeConfigAuthority === "string" && !!s.transferFeeConfigAuthority;
  const olderBps = chargedBps(older);
  const newerBps = chargedBps(newer);
  const newerEpoch = Number(newer?.epoch ?? 0);

  // Token-2022 charges the newer fee once its epoch has started, the older one before that.
  let nowBps: number;
  let scheduledBps: number | null = null;
  if (olderBps === newerBps) {
    nowBps = newerBps;
  } else if (epoch === null) {
    // Can't tell which of the two is live. Say only what holds either way.
    const hi = Math.max(olderBps, newerBps);
    return {
      name: "transferFeeConfig",
      plain: `This token has a transfer fee of up to ${feePct(hi)} set, but Scope couldn't confirm whether it applies right now.`,
      severity: hi >= 1_000 ? "high" : "medium",
    };
  } else if (epoch >= newerEpoch) {
    nowBps = newerBps;
  } else {
    nowBps = olderBps;
    scheduledBps = newerBps;
  }

  const parts: string[] = [];
  if (nowBps > 0) {
    parts.push(`Every transfer pays a fee of up to ${feePct(nowBps)} of the amount.`);
    if (scheduledBps !== null) {
      parts.push(
        scheduledBps > 0
          ? `It is set to change to ${feePct(scheduledBps)} within a few days.`
          : "It is set to end within a few days.",
      );
    }
  } else if (scheduledBps !== null && scheduledBps > 0) {
    parts.push(`There is no transfer fee today, but a fee of up to ${feePct(scheduledBps)} is set to start within a few days.`);
  }
  if (authority) {
    parts.push(
      parts.length
        ? "The issuer can raise it to as much as 100%, taking effect a few days after a change."
        : "There is no transfer fee today, but the issuer can add one of up to 100%, taking effect a few days after the change.",
    );
  }
  if (!parts.length) return null;
  const worst = Math.max(nowBps, scheduledBps ?? 0);
  return { name: "transferFeeConfig", plain: parts.join(" "), severity: worst >= 1_000 ? "high" : "medium" };
}

/**
 * Turn a mint's parsed Token-2022 extensions into holder-facing risks. Only
 * extensions whose current state can hurt a holder are returned. `epoch` is the
 * current epoch, needed to tell which transfer fee is live (null if unknown).
 */
export function assessExtensions(
  extensions: MintExtension[] | undefined,
  ctx: { freezeAuthority: string | null; epoch: number | null },
): RiskyExtension[] {
  const out: RiskyExtension[] = [];
  const add = (name: string, plain: string, severity: RiskyExtension["severity"]) => out.push({ name, plain, severity });
  let unreadable = false;
  for (const e of extensions ?? []) {
    const s = e.state ?? {};
    switch (e.extension) {
      case "permanentDelegate":
        if (s.delegate) add(e.extension, "A permanent delegate can move or burn tokens from any wallet.", "high");
        break;
      case "transferHook":
        // Token-2022 refuses a hook with neither a program nor an authority, and the
        // authority can point the hook at a new program at once, with no delay.
        if (s.programId) {
          add(
            e.extension,
            s.authority
              ? "Every transfer runs custom program code, which can block sells. The issuer can swap in different code at any time."
              : "Every transfer runs custom program code, which can block sells.",
            "high",
          );
        } else if (s.authority) {
          add(e.extension, "The issuer can attach custom code to every transfer at any time, which could block sells.", "medium");
        }
        break;
      case "pausableConfig":
        if (s.paused === true) {
          add(
            e.extension,
            s.authority
              ? "Transfers are paused right now. No one can move, buy or sell this token until the issuer resumes them."
              : "Transfers are paused, and no one holds the authority to resume them.",
            "high",
          );
        } else if (s.authority) {
          add(e.extension, "The issuer can pause all transfers at any time.", "high");
        }
        break;
      case "nonTransferable":
        add(e.extension, "Tokens cannot be transferred at all.", "high");
        break;
      case "defaultAccountState":
        // Changing the default needs the mint's freeze authority.
        if (s.accountState === "frozen") {
          add(
            e.extension,
            ctx.freezeAuthority
              ? "New holder accounts start frozen. A buyer can't move the token until the issuer unfreezes their account."
              : "New holder accounts start frozen, and no one holds the authority to unfreeze them.",
            "high",
          );
        } else if (ctx.freezeAuthority) {
          add(e.extension, "The issuer can make new holder accounts start frozen.", "medium");
        }
        break;
      case "transferFeeConfig": {
        const fee = assessTransferFee(s, ctx.epoch);
        if (fee) out.push(fee);
        break;
      }
      case "confidentialTransferMint":
        // With no authority and no auto-approval, no new account can turn on hidden
        // balances, but accounts approved before that can still hold them.
        add(
          e.extension,
          s.authority || s.autoApproveNewAccounts === true
            ? "Balances can be hidden from public view."
            : "Holders approved earlier may keep their balances hidden from public view, though no new holders can be approved.",
          "medium",
        );
        break;
      case "unparseableExtension":
        unreadable = true;
        break;
    }
  }
  if (unreadable) {
    out.push({
      name: "unparseableExtension",
      plain: "Scope couldn't read one of this token's extensions, so this check may be incomplete.",
      severity: "medium",
    });
  }
  return out;
}

async function currentEpoch(slot: number | undefined): Promise<number | null> {
  try {
    const info = await rpc<{ epoch: number }>("getEpochInfo", [{ commitment: "confirmed" }]);
    if (Number.isFinite(info.epoch)) return info.epoch;
  } catch {
    // fall through
  }
  // Mainnet epochs are a fixed 432,000 slots with no warmup.
  return slot ? Math.floor(slot / 432_000) : null;
}

export async function getMintFacts(mint: string): Promise<MintFacts | null> {
  const result = await rpc<{ context?: { slot?: number }; value: ParsedAccount<MintInfo> | null }>("getAccountInfo", [
    mint,
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);
  const acct = result.value;
  if (!acct || acct.data?.parsed?.type !== "mint") return null;
  const info = acct.data.parsed.info;
  const program = acct.owner === TOKEN_2022_PROGRAM ? "token-2022" : "spl-token";
  const exts = info.extensions ?? [];
  const epoch = exts.some((e) => e.extension === "transferFeeConfig") ? await currentEpoch(result.context?.slot) : null;

  return {
    program,
    decimals: info.decimals,
    supply: Number(info.supply) / 10 ** info.decimals,
    mintAuthority: info.mintAuthority,
    freezeAuthority: info.freezeAuthority,
    riskyExtensions: assessExtensions(exts, { freezeAuthority: info.freezeAuthority, epoch }),
    extensions: exts.map((e) => e.extension),
  };
}

/* ---------- Largest holders ---------- */

/**
 * What a token account's owner is:
 *  - pool: a DEX pool or bonding curve
 *  - program: a program, a program's data account, or a known protocol vault (lending, bridge, perps)
 *  - burn: the burn address
 *  - multisig: a Squads vault or an SPL Token multisig, proven from the chain; people control it
 *  - contract: a program-derived address with no data of its own that couldn't be identified. It
 *    could be a team treasury, a vesting lock or a protocol vault, so it is left out of wallet
 *    concentration and reported on its own
 *  - wallet: a plain key
 */
export type OwnerKind = "pool" | "program" | "multisig" | "burn" | "contract" | "wallet";

export type OwnerClass = { kind: OwnerKind; label?: string };

/** Kinds left out of wallet concentration. */
export const NON_WALLET_KINDS: ReadonlySet<OwnerKind> = new Set<OwnerKind>(["pool", "program", "burn", "contract"]);

export type Holder = {
  tokenAccount: string;
  owner: string;
  amount: number;
  /**
   * Left out of wallet concentration: the tokens sit with a pool, a program, the
   * burn address, or a contract account that couldn't be identified (ownerKind
   * "contract"). Multisig vaults with proof are NOT flagged.
   */
  isProgramOwned: boolean;
  /** What the owner is, when known. */
  ownerKind?: OwnerKind;
  /** Short display name for the owner when it isn't a plain wallet, e.g. "Raydium pool". */
  label?: string;
};

const BURN_ADDRESSES: Record<string, string> = {
  "1nc1nerator11111111111111111111111111111111": "Burn address",
};

/**
 * Pool authorities that are bare PDAs (no data, owned by the System program), so
 * their account can't reveal them. Each one is derived from its program's seed.
 */
const POOL_AUTHORITIES: Record<string, string> = {
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1": "Raydium pool", // AMM v4, seed "amm authority"
  GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL: "Raydium pool", // CPMM, seed "vault_and_lp_mint_auth_seed"
  WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh: "Raydium LaunchLab curve", // seed "vault_auth_seed"
  HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC: "Meteora pool", // DAMM v2, seed "pool_authority"
  FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM: "Meteora bonding curve", // DBC, seed "pool_authority"
};

/**
 * Protocol vault authorities that are bare PDAs too: the tokens are bridged
 * supply or user deposits, not anyone's own holding. Each is derived from its
 * program's seeds and checked against the chain.
 */
const PROTOCOL_AUTHORITIES: Record<string, string> = {
  GugU1tP7doLeTw9hQP51xRJyS8Da1fWxuiy2rVrnMD2m: "Wormhole bridge", // token bridge, seed "custody_signer"
  "9DrvZvyWh1HuAoZxvYWMvkf2XCzryCpGgHqrMjyDWpmo": "Kamino lending", // seed "lma" + main market
  B9spsrMK6pJicYtukaZzDyzsUQLgc3jbx5gHVwdDxb6y: "Kamino lending", // JLP market
  "81BgcfZuZf9bESLvw3zDkh7cZmMtDwTPgkCvYu7zx26o": "Kamino lending", // altcoins market
  Dx8iy2o46sK1DzWbEcznqSKeLbLVeu7otkibA3WohGAj: "Kamino lending", // Jito market
  JCNCMFXo5M5qwUPg2Utu1u6YWp3MbygxqBsBeXXJfrw: "Drift vault", // seed "drift_signer"
  DdZR6zRFiUt4S5mg7AV1uKB2z1f1WzcNYCaTEEWPAuby: "Solend lending", // main market authority
};

/** Programs whose own accounts hold pool reserves (the vault's owner is the pool account). */
const POOL_PROGRAMS: Record<string, string> = {
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca pool",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium pool",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora pool",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora pool",
  "24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi": "Meteora vault",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap pool",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun bonding curve",
  MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG: "Moonshot curve",
};

const SQUADS_V4 = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";
const SQUADS_V3 = "SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu";
/** Size of an SPL Token multisig account. */
const TOKEN_MULTISIG_SPACE = 355;

/** Account header from a zero-length dataSlice read; `space` is the data size when the RPC reports it. */
type OwnerAccount = BareAccount & { space?: number };

/**
 * Classify a token account's owner from what its own account shows. `acct` is
 * the owner's account header (null when it has none); pass undefined for
 * on-curve owners, which need no lookup. A bare PDA comes back as "contract"
 * here; proveMultisigs can upgrade it.
 */
function classifyOwner(owner: string, acct: OwnerAccount | null | undefined): OwnerClass {
  if (BURN_ADDRESSES[owner]) return { kind: "burn", label: BURN_ADDRESSES[owner] };
  if (POOL_AUTHORITIES[owner]) return { kind: "pool", label: POOL_AUTHORITIES[owner] };
  if (PROTOCOL_AUTHORITIES[owner]) return { kind: "program", label: PROTOCOL_AUTHORITIES[owner] };
  if (acct?.executable) return { kind: "program", label: "Program" };
  if (acct && acct.owner !== SYSTEM_PROGRAM) {
    if ((acct.owner === TOKEN_PROGRAM || acct.owner === TOKEN_2022_PROGRAM) && acct.space === TOKEN_MULTISIG_SPACE) {
      return { kind: "multisig", label: "Token multisig" };
    }
    const pool = POOL_PROGRAMS[acct.owner];
    return pool ? { kind: "pool", label: pool } : { kind: "program", label: "Program" };
  }
  // A PDA with no data of its own: a Squads vault, a treasury, a vesting lock or
  // a protocol's vault signer. Without proof of which, it stays unidentified.
  if (offCurve(owner)) return { kind: "contract", label: "Unidentified contract" };
  return { kind: "wallet" };
}

type RawTx = {
  transaction?: { message?: { accountKeys?: (string | { pubkey: string })[] } };
  meta?: { loadedAddresses?: { writable?: string[]; readonly?: string[] } | null } | null;
};

/** Several RPC calls in one HTTP request. A call that errors comes back as null. Throws when the request fails. */
async function rpcBatch<T>(calls: [string, unknown[]][]): Promise<(T | null)[]> {
  if (!calls.length) return [];
  const res = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RPC batch HTTP ${res.status}`);
  const json = (await res.json()) as { id?: unknown; result?: T; error?: unknown }[] | { error?: { message?: string } };
  if (!Array.isArray(json)) throw new Error(`RPC batch: ${json.error?.message ?? "bad response"}`);
  const out: (T | null)[] = calls.map(() => null);
  for (const r of json) if (typeof r.id === "number" && r.id >= 0 && r.id < out.length && !r.error && r.result != null) out[r.id] = r.result;
  return out;
}

/** Recent transactions read per unidentified owner when looking for proof that it is a multisig vault. */
const PROOF_TXS = 3;
/** Unidentified owners checked per call, largest first. */
const PROOF_OWNERS = 4;

/**
 * Proof that a bare PDA is a Squads vault: one of its recent transactions names a
 * multisig account from which the PDA derives (v4 vault index 0..3, v3
 * authority index 1..3). Owners with no proof are left out of the map, and so
 * is everything when the lookups fail, so a failure never turns into a guess.
 */
async function proveMultisigs(owners: string[]): Promise<Map<string, string>> {
  const proven = new Map<string, string>();
  const list = owners.slice(0, PROOF_OWNERS);
  if (!list.length) return proven;
  try {
    const { getProgramDerivedAddress, getAddressEncoder } = await import("@solana/kit");
    const enc = getAddressEncoder();
    const text = new TextEncoder();
    const sigLists = await rpcBatch<{ signature: string; err: unknown }[]>(
      list.map((o) => ["getSignaturesForAddress", [o, { limit: PROOF_TXS, commitment: "confirmed" }]]),
    );
    const wanted: { owner: string; sig: string }[] = [];
    sigLists.forEach((sigs, i) => (sigs ?? []).filter((s) => !s.err).forEach((s) => wanted.push({ owner: list[i], sig: s.signature })));
    const txs = await rpcBatch<RawTx>(
      wanted.map((w) => ["getTransaction", [w.sig, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]]),
    );
    for (let i = 0; i < txs.length; i++) {
      const tx = txs[i];
      const { owner } = wanted[i];
      if (!tx || proven.has(owner)) continue;
      const keys = [
        ...(tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey)),
        ...(tx.meta?.loadedAddresses?.writable ?? []),
        ...(tx.meta?.loadedAddresses?.readonly ?? []),
      ];
      const v4 = keys.includes(SQUADS_V4);
      const v3 = keys.includes(SQUADS_V3);
      if (!v4 && !v3) continue;
      for (const k of new Set(keys)) {
        if (proven.has(owner)) break;
        let key: Uint8Array;
        try {
          key = new Uint8Array(enc.encode(address(k)));
        } catch {
          continue;
        }
        const tries: [string, Uint8Array[]][] = [];
        if (v4) for (let idx = 0; idx < 4; idx++) tries.push([SQUADS_V4, [text.encode("multisig"), key, text.encode("vault"), Uint8Array.of(idx)]]);
        if (v3) for (let idx = 1; idx < 4; idx++) tries.push([SQUADS_V3, [text.encode("squad"), key, Uint8Array.of(idx, 0, 0, 0), text.encode("authority")]]);
        for (const [program, seeds] of tries) {
          const [pda] = await getProgramDerivedAddress({ programAddress: address(program), seeds });
          if (pda === owner) {
            proven.set(owner, "Squads multisig");
            break;
          }
        }
      }
    }
  } catch {
    // No proof is the safe answer.
  }
  return proven;
}

async function getBareAccounts(addrs: string[]): Promise<(OwnerAccount | null)[]> {
  const params = [addrs, { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" }];
  try {
    return (await rpc<{ value: (OwnerAccount | null)[] }>("getMultipleAccounts", params)).value;
  } catch {
    await new Promise((r) => setTimeout(r, 400));
    return (await rpc<{ value: (OwnerAccount | null)[] }>("getMultipleAccounts", params)).value;
  }
}

/**
 * Classify owner addresses (wallets or PDAs), in the order given by importance
 * (largest holder first). On-curve keys are wallets with no lookup. Throws when
 * the owners' accounts can't be read; a failed multisig proof only leaves the
 * PDA unidentified.
 */
export async function classifyOwners(owners: string[]): Promise<Map<string, OwnerClass>> {
  const out = new Map<string, OwnerClass>();
  const unique = [...new Set(owners)].filter(Boolean);
  const toLookUp = unique.filter((o) => offCurve(o) && !BURN_ADDRESSES[o] && !POOL_AUTHORITIES[o] && !PROTOCOL_AUTHORITIES[o]);
  const accts = new Map<string, OwnerAccount | null>();
  if (toLookUp.length) {
    const found = await getBareAccounts(toLookUp);
    toLookUp.forEach((o, i) => accts.set(o, found[i] ?? null));
  }
  for (const o of unique) out.set(o, classifyOwner(o, offCurve(o) ? accts.get(o) : undefined));
  const unproven = unique.filter((o) => out.get(o)?.kind === "contract");
  const proven = await proveMultisigs(unproven);
  for (const [o, label] of proven) out.set(o, { kind: "multisig", label });
  return out;
}

/**
 * Top 20 token accounts, resolved to their owners and classified. Throws when the
 * owners can't be classified, rather than guessing which ones are pools.
 */
export async function getLargestHolders(mint: string): Promise<Holder[]> {
  const largest = await rpc<{ value: { address: string; uiAmount: number | null; amount: string; decimals: number }[] }>(
    "getTokenLargestAccounts",
    [mint, { commitment: "confirmed" }],
  );
  const accounts = largest.value;
  if (!accounts.length) return [];
  const infos = await rpc<{ value: (ParsedAccount<{ owner: string; tokenAmount: { uiAmount: number } }> | null)[] }>(
    "getMultipleAccounts",
    [accounts.map((a) => a.address), { encoding: "jsonParsed", commitment: "confirmed" }],
  );
  const owners = accounts.map((_, i) => infos.value[i]?.data?.parsed?.info?.owner ?? "");
  const classes = await classifyOwners(owners);

  return accounts.map((a, i) => {
    const owner = owners[i];
    const amount = a.uiAmount ?? Number(a.amount) / 10 ** a.decimals;
    const c = owner ? classes.get(owner) : undefined;
    if (!c) return { tokenAccount: a.address, owner, amount, isProgramOwned: false };
    return {
      tokenAccount: a.address,
      owner,
      amount,
      isProgramOwned: NON_WALLET_KINDS.has(c.kind),
      ownerKind: c.kind,
      ...(c.label ? { label: c.label } : {}),
    };
  });
}

/* ---------- Wallet balances ---------- */

export type WalletToken = { mint: string; amount: number; decimals: number; program: "spl-token" | "token-2022" };

/** Every fungible token balance a wallet holds, across both token programs. */
export async function getWalletTokens(owner: string): Promise<WalletToken[]> {
  type TA = { value: { account: ParsedAccount<{ mint: string; tokenAmount: { uiAmount: number; decimals: number; amount: string } }> }[] };
  const [classic, t22] = await Promise.all([
    rpc<TA>("getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    rpc<TA>("getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed", commitment: "confirmed" }]),
  ]);
  const merged = new Map<string, WalletToken>();
  for (const [list, program] of [
    [classic.value, "spl-token"],
    [t22.value, "token-2022"],
  ] as const) {
    for (const { account } of list) {
      const info = account.data.parsed.info;
      const amt = info.tokenAmount.uiAmount ?? 0;
      if (amt <= 0 || info.tokenAmount.decimals === 0) continue; // skip empty accounts and NFTs
      const prev = merged.get(info.mint);
      merged.set(info.mint, {
        mint: info.mint,
        amount: (prev?.amount ?? 0) + amt,
        decimals: info.tokenAmount.decimals,
        program,
      });
    }
  }
  return [...merged.values()];
}

export async function getSolBalance(owner: string): Promise<number> {
  const r = await rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]);
  return r.value / 1e9;
}

/* ---------- What is this address? ---------- */

export type AddressKind =
  /** A token mint (either token program). */
  | { kind: "mint" }
  /** System-owned, or no account yet: something a person (or a multisig) controls. */
  | { kind: "wallet" }
  /** One holder's balance of one token. */
  | { kind: "tokenAccount"; mint: string; owner: string }
  /** An executable program. */
  | { kind: "program" }
  /** A data account owned by some program: a pool, a bonding curve, a stake or vote account, and so on. */
  | { kind: "other"; owner: string };

/** Read an address's account and say what kind of thing it is. Throws when the RPC fails. */
export async function inspectAddress(addr: string): Promise<AddressKind> {
  const r = await rpc<{ value: (ParsedAccount<Record<string, unknown>> | { owner: string; executable: boolean; data: unknown }) | null }>(
    "getAccountInfo",
    [addr, { encoding: "jsonParsed", commitment: "confirmed" }],
  );
  const v = r.value;
  if (!v) return { kind: "wallet" }; // unfunded or never-used wallets have no account
  const data = (v as ParsedAccount<Record<string, unknown>>).data;
  const parsed = data && typeof data === "object" && !Array.isArray(data) ? data.parsed : undefined;
  const isTokenProgram = v.owner === TOKEN_PROGRAM || v.owner === TOKEN_2022_PROGRAM;
  if (isTokenProgram && parsed?.type === "mint") return { kind: "mint" };
  if (isTokenProgram && parsed?.type === "account") {
    const mint = parsed.info.mint;
    const owner = parsed.info.owner;
    if (typeof mint === "string" && typeof owner === "string") return { kind: "tokenAccount", mint, owner };
  }
  if (v.executable) return { kind: "program" };
  if (v.owner === SYSTEM_PROGRAM) {
    // Durable nonce accounts are System-owned too, but nobody's wallet.
    return data && typeof data === "object" && !Array.isArray(data) && data.program === "nonce"
      ? { kind: "other", owner: v.owner }
      : { kind: "wallet" };
  }
  return { kind: "other", owner: v.owner };
}

/** Decide whether a base58 string is a mint, a wallet, or neither. */
export async function classifyAddress(addr: string): Promise<"mint" | "wallet" | "unknown"> {
  const k = await inspectAddress(addr);
  return k.kind === "mint" || k.kind === "wallet" ? k.kind : "unknown";
}

/* ---------- .sol names (Solana Name Service) ---------- */

const NAME_PROGRAM = "namesLPneVptA9Z5rqUDD9tMTWEJwofgaYwp8cawRkX";
const SOL_TLD = "58PwtjSDuFHuUkYjH9BYnnQKHfwo9reZhC2zMJv9JPkx";
/** Bonfida's name tokenizer: a tokenized name is owned by its NftRecord, and the NFT holder owns the name. */
const NAME_TOKENIZER = "nftD3vbNkNqfj2Sd3HZwbpw4BxxKWr4AjGb9X38JeZk";
const NFT_RECORD_ACTIVE = 2;

type B64Account = { data: [string, string]; owner: string; executable: boolean; lamports: number };

/**
 * Can this address stand in as "the wallet" behind a name? On-curve keys can.
 * An off-curve address only when it is a System-owned account (a PDA wallet
 * such as a Squads vault); escrows and other program accounts can't.
 */
async function isWalletLike(a: string): Promise<boolean> {
  if (!offCurve(a)) return true;
  const r = await rpc<{ value: BareAccount | null }>("getAccountInfo", [
    a,
    { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" },
  ]);
  return !!r.value && r.value.owner === SYSTEM_PROGRAM && !r.value.executable;
}

/** The wallet holding a 1-of-1 NFT, or null when it can't be pinned down. */
async function nftHolder(mint: string): Promise<string | null> {
  // One filtered scan finds the holder directly; the public RPC serves it far more
  // readily than getTokenLargestAccounts.
  type Scan = { pubkey: string; account: ParsedAccount<{ owner?: string; mint?: string; tokenAmount?: { amount?: string } }> }[];
  try {
    const scan = await rpc<Scan>("getProgramAccounts", [
      TOKEN_PROGRAM,
      {
        encoding: "jsonParsed",
        commitment: "confirmed",
        filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: mint } }],
      },
    ]);
    const holding = scan.filter((a) => a.account?.data?.parsed?.info?.tokenAmount?.amount === "1");
    if (holding.length > 1) return null;
    const info = holding[0]?.account.data.parsed.info;
    if (info) return info.mint === mint && typeof info.owner === "string" ? info.owner : null;
  } catch {
    // fall back to the largest-accounts lookup below
  }
  const largest = await rpc<{ value: { address: string; amount: string }[] }>("getTokenLargestAccounts", [
    mint,
    { commitment: "confirmed" },
  ]);
  const holding = largest.value.filter((a) => a.amount === "1");
  if (holding.length !== 1) return null;
  const acct = await rpc<{ value: ParsedAccount<{ owner?: string; mint?: string }> | null }>("getAccountInfo", [
    holding[0].address,
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);
  const info = acct.value?.data?.parsed?.info;
  if (!info || info.mint !== mint || typeof info.owner !== "string") return null;
  return info.owner;
}

/**
 * Resolve "name.sol" to the wallet that owns it by deriving the name account
 * directly. Tokenized names resolve to the holder of the name NFT. Returns null
 * whenever the owner isn't a wallet (an escrow, a program account) or any read
 * fails to confirm it.
 */
export async function resolveSolName(input: string): Promise<string | null> {
  const { getProgramDerivedAddress, getAddressEncoder, getAddressDecoder } = await import("@solana/kit");
  const { createHash } = await import("node:crypto");
  const name = input.toLowerCase().trim().replace(/\.sol$/, "");
  if (!name || name.includes(".")) return null; // subdomains not supported
  const enc = getAddressEncoder();
  const dec = getAddressDecoder();
  const hashed = createHash("sha256").update("SPL Name Service" + name).digest();
  const [pda] = await getProgramDerivedAddress({
    programAddress: address(NAME_PROGRAM),
    seeds: [hashed, new Uint8Array(32), enc.encode(address(SOL_TLD))],
  });
  const [recordKey] = await getProgramDerivedAddress({
    programAddress: address(NAME_TOKENIZER),
    seeds: [new TextEncoder().encode("nft_record"), enc.encode(pda)],
  });
  const r = await rpc<{ value: (B64Account | null)[] }>("getMultipleAccounts", [
    [pda, recordKey],
    { encoding: "base64", commitment: "confirmed" },
  ]);
  const [nameAcct, recordAcct] = r.value;
  if (!nameAcct || nameAcct.owner !== NAME_PROGRAM) return null;
  // Name registry header: parent (0..32), owner (32..64), class (64..96).
  const bytes = Buffer.from(nameAcct.data[0], "base64");
  if (bytes.length < 96) return null;
  const owner: string = dec.decode(bytes.subarray(32, 64));

  if (owner === recordKey) {
    // NftRecord: tag (0), nonce (1), name account (2..34), owner (34..66), nft mint (66..98).
    if (!recordAcct || recordAcct.owner !== NAME_TOKENIZER) return null;
    const rec = Buffer.from(recordAcct.data[0], "base64");
    if (rec.length < 98 || rec[0] !== NFT_RECORD_ACTIVE) return null;
    if (dec.decode(rec.subarray(2, 34)) !== pda) return null;
    const holder = await nftHolder(dec.decode(rec.subarray(66, 98)));
    return holder && (await isWalletLike(holder)) ? holder : null;
  }
  return (await isWalletLike(owner)) ? owner : null;
}

