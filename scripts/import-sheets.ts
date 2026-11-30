// One-off import of old Google Sheets reports into `reports` (archive rows have sheet_row set).
// Run: npm run db:import [path]   (default data/sheets-export.json, format {values: string[][]})
// Must run BEFORE the first app report: rows are inserted in sheet order so id = chronology.
// Re-running only updates already imported rows (by sheet_row).
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
// .ts extension: script runs directly in Node (type stripping), no bundler to resolve it
import { num, parseComment } from "./sheets-parse.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = neon(url);

const file = process.argv[2] ?? "data/sheets-export.json";
const [header, ...rows] = (JSON.parse(readFileSync(file, "utf8")) as { values: string[][] }).values;

const expected = ["Date", "Starting Cash", "Daily Income", "Total Expences", "Comment"];
if (expected.some((h, i) => header[i] !== h)) throw new Error(`Unexpected header: ${header}`);
if (!rows.length) throw new Error("No data rows");

const records = rows.map((r, i) => {
  const expenses = parseComment(r[4] ?? "");
  return {
    sheet_row: i + 2,
    report_date: r[0],
    starting_cash: num(r[1]),
    daily_income: num(r[2]),
    total_expenses: Math.round(expenses.reduce((s, e) => s + e.amount, 0) * 100) / 100,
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

// New archive rows after app reports would break "id = chronology" — refuse
const [{ app, archived }] = (await sql`
  SELECT count(*) FILTER (WHERE sheet_row IS NULL)::int AS app,
         count(*) FILTER (WHERE sheet_row IS NOT NULL)::int AS archived
  FROM reports`) as { app: number; archived: number }[];
if (app > 0 && archived < records.length) {
  throw new Error(`reports already has ${app} app reports; importing new archive rows would break id order`);
}

// Single statement; ORDER BY keeps ids in sheet (= chronological) order
await sql`
  INSERT INTO reports (sheet_row, report_date, starting_cash, daily_income, total_expenses,
                       ending_cash, expenses, comment_raw)
  SELECT sheet_row, report_date, starting_cash, daily_income, total_expenses,
         ending_cash, expenses, comment_raw
  FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS x(
    sheet_row int, report_date date, starting_cash numeric, daily_income numeric,
    total_expenses numeric, ending_cash numeric, expenses jsonb, comment_raw text)
  ORDER BY sheet_row
  ON CONFLICT (sheet_row) DO UPDATE SET
    report_date = EXCLUDED.report_date, starting_cash = EXCLUDED.starting_cash,
    daily_income = EXCLUDED.daily_income, total_expenses = EXCLUDED.total_expenses,
    ending_cash = EXCLUDED.ending_cash, expenses = EXCLUDED.expenses,
    comment_raw = EXCLUDED.comment_raw`;

const last = records.at(-1)!;
console.log(`Imported ${records.length} rows. Last: row ${last.sheet_row}, ${last.report_date}, income ${last.daily_income}`);
