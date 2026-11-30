// One-off import of old Google Sheets reports into legacy_reports.
// Run: npm run db:import [path]   (default data/sheets-export.json, format {values: string[][]})
// Idempotent: re-running updates rows by sheet_row.
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = neon(url);

const file = process.argv[2] ?? "data/sheets-export.json";
const [header, ...rows] = (JSON.parse(readFileSync(file, "utf8")) as { values: string[][] }).values;

const expected = ["Date", "Starting Cash", "Daily Income", "Total Expences", "Comment"];
if (expected.some((h, i) => header[i] !== h)) throw new Error(`Unexpected header: ${header}`);

// Sheet uses both "3728.5" and "3728,5"
const num = (s: string) => Number(String(s).trim().replace(",", "."));

// "Cat:  desc - 100; Cat2:   - 50" -> [{category, description, amount}]; empty "- null" rows are skipped
function parseComment(c: string) {
  if (!c.trim()) return [];
  return c.split("; ").flatMap((part) => {
    const colon = part.indexOf(":");
    const rest = part.slice(colon + 1);
    const dash = rest.lastIndexOf(" - "); // last one: descriptions may contain " - "
    const amount = num(rest.slice(dash + 3));
    if (colon < 0 || dash < 0 || !Number.isFinite(amount)) return [];
    return [{ category: part.slice(0, colon).trim(), description: rest.slice(0, dash).trim(), amount }];
  });
}

const records = rows.map((r, i) => ({
  sheet_row: i + 2,
  report_date: r[0],
  starting_cash: num(r[1]),
  daily_income: num(r[2]),
  ending_cash: num(r[3]),
  expenses: parseComment(r[4] ?? ""),
  comment_raw: r[4] ?? "",
}));

// Fail loudly instead of importing garbage
const broken = records.filter(
  (r) =>
    !/^\d{4}-\d{2}-\d{2}$/.test(r.report_date) ||
    ![r.starting_cash, r.daily_income, r.ending_cash].every(Number.isFinite)
);
if (broken.length) throw new Error(`Bad rows: ${broken.map((r) => r.sheet_row).join(", ")}`);

// Single statement for all rows
await sql`
  INSERT INTO legacy_reports (sheet_row, report_date, starting_cash, daily_income, ending_cash, expenses, comment_raw)
  SELECT sheet_row, report_date, starting_cash, daily_income, ending_cash, expenses, comment_raw
  FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS x(
    sheet_row int, report_date date, starting_cash numeric, daily_income numeric,
    ending_cash numeric, expenses jsonb, comment_raw text)
  ON CONFLICT (sheet_row) DO UPDATE SET
    report_date = EXCLUDED.report_date, starting_cash = EXCLUDED.starting_cash,
    daily_income = EXCLUDED.daily_income, ending_cash = EXCLUDED.ending_cash,
    expenses = EXCLUDED.expenses, comment_raw = EXCLUDED.comment_raw`;

const last = records.at(-1)!;
console.log(`Imported ${records.length} rows. Last: row ${last.sheet_row}, ${last.report_date}, ending ${last.ending_cash}`);
