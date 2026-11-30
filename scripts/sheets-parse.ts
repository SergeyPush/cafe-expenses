// Pure parsing helpers for the Google Sheets import (no I/O, unit-tested)
// .ts extension: imported by a script that runs directly in Node (type stripping)
import { sumExpenses } from "../shared/report.ts";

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

export const SHEET_HEADER = ["Date", "Starting Cash", "Daily Income", "Total Expences", "Comment"];

// Row shape inserted into `reports` for archive data
export interface ArchiveRecord {
  sheet_row: number;
  report_date: string;
  starting_cash: number;
  daily_income: number;
  total_expenses: number;
  ending_cash: number;
  expenses: ParsedExpense[];
  comment_raw: string;
}

/**
 * Sheet values (header + rows) -> archive records in sheet order.
 * Throws on unexpected header, no data, or rows with bad date / numbers.
 */
export function buildArchiveRecords(values: string[][]): ArchiveRecord[] {
  const [header = [], ...rows] = values;
  if (SHEET_HEADER.some((h, i) => header[i] !== h)) throw new Error(`Unexpected header: ${header}`);
  if (!rows.length) throw new Error("No data rows");

  const records = rows.map((r, i) => {
    const expenses = parseComment(r[4] ?? "");
    return {
      sheet_row: i + 2, // row 1 is the header
      report_date: r[0] ?? "",
      starting_cash: num(r[1]),
      daily_income: num(r[2]),
      total_expenses: sumExpenses(expenses), // same rule as app reports
      ending_cash: num(r[3]), // sheet column "Total Expences" actually held ending cash
      expenses,
      comment_raw: r[4] ?? "",
    };
  });

  // Fail loudly instead of importing garbage
  const broken = records.filter(
    (r) =>
      !/^\d{4}-\d{2}-\d{2}$/.test(r.report_date) ||
      ![r.starting_cash, r.daily_income, r.ending_cash].every(Number.isFinite)
  );
  if (broken.length) throw new Error(`Bad rows: ${broken.map((r) => r.sheet_row).join(", ")}`);
  return records;
}

/**
 * Archive rows must get lower ids than app reports (id = chronology).
 * Adding new archive rows after app reports exist would break that; updating existing ones is fine.
 */
export function assertCanImport(counts: { app: number; archived: number }, total: number) {
  if (counts.app > 0 && counts.archived < total) {
    throw new Error(
      `reports already has ${counts.app} app reports; importing new archive rows would break id order`
    );
  }
}
