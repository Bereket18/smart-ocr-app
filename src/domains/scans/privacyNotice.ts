/** AsyncStorage key for the one-time first-run privacy notice. */
export const PRIVACY_NOTICE_KEY = "smartocr.privacyNotice.v1";

/** Purified so it can be unit-tested without a React Native runtime. */
export function shouldShowNotice(stored: string | null): boolean {
  return stored !== "seen";
}
