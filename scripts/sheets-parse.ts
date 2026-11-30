// Pure parsing helpers for the Google Sheets import (no I/O, unit-tested)

/** Sheet number cell -> number. Accepts "3728.5" and "3728,5"; empty -> NaN (not 0). */
export const num = (s: string) => {
  const t = String(s ?? "").trim();
  return t === "" ? NaN : Number(t.replace(",", "."));
};

export interface ParsedExpense {
  category: string;
  description: string;
  amount: number;
}

/**
 * Comment cell "Cat:  desc - 100; Cat2:   - 50" -> expenses.
 * Parts without a valid amount (e.g. "- null" from empty form rows) are skipped.
 */
export function parseComment(c: string): ParsedExpense[] {
  if (!c.trim()) return [];
  return c.split("; ").flatMap((part) => {
    const colon = part.indexOf(":");
    if (colon < 0) return [];
    const rest = part.slice(colon + 1);
    const dash = rest.lastIndexOf(" - "); // last one: descriptions may contain " - "
    if (dash < 0) return [];
    const amount = num(rest.slice(dash + 3));
    if (!Number.isFinite(amount)) return [];
    return [{ category: part.slice(0, colon).trim(), description: rest.slice(0, dash).trim(), amount }];
  });
}
