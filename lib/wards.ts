/*
 * IPD ward names and room classes.
 * Single source of truth shared by the manual IPD registration form and the
 * Excel patient import, so both store identical values in ward_type and ward_class.
 */

export const WARD_NAMES: string[] = [
  'ICU',
  'Economic Ward 3rd',
  'Twin Sharing Ward 3rd',
  'Single Ward 4th A',
  'Single Ward 4th B',
  'Deluxe Ward 4th A',
  'Deluxe Ward 4th B',
  'Single Ward 5th A',
  'Single Ward 5th B',
  'Deluxe Ward 5th A',
];

export const ROOM_CLASSES: string[] = ['DAY CARE', 'SINGLE', 'ECONOMIC', 'ICU', 'TWIN SHARING', 'DELUXE'];

/** Collapses runs of whitespace and trims the ends. */
export function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Returns the configured value matching the input ignoring case and extra spaces, or null. */
export function matchKnownValue(known: string[], raw: string): string | null {
  const key = normalizeSpaces(raw).toLowerCase();
  if (!key) return null;
  return known.find((k) => k.toLowerCase() === key) ?? null;
}
