// The one place that reads a number a coach typed: amounts, food search, targets and custom foods. Pure.

/** Largest amount a row accepts (a typo guard; a meal's saved macros must stay under 9999.95). */
export const MAX_QUANTITY = 9999;

function readDecimal(text: string): number | null {
  const t = text.trim();
  // A comma before exactly three digits separates thousands ("1,000"); any other single comma is a decimal comma ("1,5", "0,125").
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
  return /^(\d+([.,]\d+)?|[.,]\d+)$/.test(t) ? Number(t.replace(',', '.')) : null;
}

/** "2", "1.5", "1,5", "1,000", "1/2". null for anything else, so nothing half-typed becomes a number. */
export function readNumber(text: string): number | null {
  const [top, bottom, ...rest] = text.split('/');
  const a = readDecimal(top);
  if (bottom === undefined || a === null) return a;
  const b = readDecimal(bottom);
  return rest.length > 0 || !b ? null : a / b;
}
