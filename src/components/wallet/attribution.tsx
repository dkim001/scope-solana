/** "Prices: CoinGecko API", the source line closing each coverage note. */
export function CgAttribution({ prefix = "Data:" }: { prefix?: string }) {
  return (
    <>
      {prefix}{" "}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="lnk">
        CoinGecko API
      </a>
    </>
  );
}
