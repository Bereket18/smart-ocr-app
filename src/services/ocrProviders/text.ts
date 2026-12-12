/**
 * Result shaping shared by every OCR provider, so an on-device ML Kit reading
 * and a cloud Vision reading arrive in the app formatted the same way.
 */

/**
 * Vision returns text with hard line breaks in the middle of sentences and
 * hyphens at line ends. Undo those two artefacts; leave everything else alone.
 */
export function cleanOcrText(raw: string): string {
  return raw
    .replace(/([a-z,])\n([a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])-\n([a-zA-Z])/g, "$1$2")
    .trim();
}

export interface RecognizedLanguage {
  languageCode: string;
}

export interface LanguageTaggedBlock {
  recognizedLanguages?: readonly RecognizedLanguage[];
}

/**
 * ML Kit reports languages per block/line rather than per image. Take the first
 * one it is confident about; "und" (undetermined) mirrors Vision's default.
 */
export function languageFromBlocks(
  blocks: readonly LanguageTaggedBlock[] | undefined,
): string {
  for (const block of blocks ?? []) {
    const code = block.recognizedLanguages?.[0]?.languageCode;
    if (code) return code;
  }
  return "und";
}
