import type { ReadPart, ReadSentence } from "../analysis/read";

/** Plain-text helpers for share surfaces (metadata, Blink, alt text). */

const partText = (p: ReadPart) => (typeof p === "string" ? p : p.t);

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\s+([.,;:!?)])/g, "$1").trim();

export function sentenceToPlainText(sentence: ReadSentence): string {
  return tidy(sentence.parts.map(partText).join(""));
}

/** The whole Read as one plain paragraph, with tones and evidence refs dropped. */
export function readToPlainText(read: ReadSentence[] | null | undefined): string {
  if (!read?.length) return "";
  return tidy(read.map(sentenceToPlainText).filter(Boolean).join(" "));
}

/** The first sentence of the Read, or "" when there is none. */
export function firstSentence(read: ReadSentence[] | null | undefined): string {
  const first = read?.[0];
  return first ? sentenceToPlainText(first) : "";
}

/**
 * Trim to at most `max` characters, preferring a sentence boundary, then a word
 * boundary with an ellipsis.
 */
export function trimText(text: string, max: number): string {
  const s = tidy(text);
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const lastStop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! "));
  if (lastStop >= max * 0.5) return head.slice(0, lastStop + 1);
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:]+$/, "")}…`;
}
