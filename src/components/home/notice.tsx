/** Message when /go sent the reader back: an unknown .sol name, a bad format, or an address that isn't a token or wallet. */
export async function SearchNotice({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const q = typeof sp.q === "string" ? sp.q : null;
  const text =
    error === "name"
      ? `${q ?? "That name"} doesn't resolve to a wallet. Check the spelling, or paste the wallet address instead.`
      : error === "format"
        ? "That isn't a Solana address. Token and wallet addresses are 32 to 44 characters long."
        : error === "account"
          ? "Scope couldn't match that address to a token or a wallet. If it's a pool or a program account, paste the token's mint address or a wallet address instead."
          : null;
  if (!text) return null;
  return (
    <p role="status" className="mx-auto mt-3 max-w-[1680px] px-3 max-lg:px-4">
      <span className="block rounded-lg bg-pane px-4 py-3 text-cell text-ink shadow-[inset_0_0_0_1px_var(--color-line)]">{text}</span>
    </p>
  );
}
