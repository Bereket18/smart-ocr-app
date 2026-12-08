import { parseDateToken } from "@/domains/documents/processors/deadlineParser";

export type TravelDateInput =
  | { ok: true; value: string | null }
  | { ok: false };

/**
 * Normalises an optional user-entered travel date.
 * Empty input means "no override" (use the boarding pass date or today).
 * Accepts ISO and the dd/mm/yyyy style common in Ethiopia.
 */
export function parseTravelDateInput(input: string): TravelDateInput {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true, value: null };

  const iso = parseDateToken(trimmed);
  return iso ? { ok: true, value: iso } : { ok: false };
}