/**
 * Whole numeric tokens: "#2", "+4,907%", "−4.2%", "$3.29M", "11.2K", "20h",
 * "13x", "1.6 to 1". The sign, currency, suffix and unit stay with the digits
 * so one value never renders in two typefaces.
 */
const NUMERIC = /([#+−-]?\$?\d[\d,]*(?:\.\d+)?(?:[KMBT](?![a-z])|x(?![a-z])|%|h(?![a-z])|m(?![a-z])|d(?![a-z])| to 1(?!\d))?)/g;

/** Sets dollar amounts, counts, multiples, ratios, windows and percentages in bright ink and the number face. */
export function Emphasize({ text, quiet = false }: { text: string; quiet?: boolean }) {
  const parts = text.split(NUMERIC);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className={quiet ? "tnum" : "tnum text-ink"}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
