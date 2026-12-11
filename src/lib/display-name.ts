/**
 * Token names are shown exactly as their deployer typed them (v5.1, the user's call:
 * "even if there's a slur you have to show it"). These helpers stay as no-ops so the
 * call sites don't change; nothing is masked and every logo is shown.
 */

export const HIDDEN_NAME_TITLE = "";

export function isMaskedName(...parts: (string | null | undefined)[]): boolean {
  void parts;
  return false;
}

/** The token's own symbol or name, unchanged. */
export function safeLabel(text: string, mint: string, ...also: (string | null | undefined)[]): string {
  void mint;
  void also;
  return text;
}
