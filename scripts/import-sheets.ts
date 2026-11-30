// One-off import of old Google Sheets reports into `reports` (archive rows have sheet_row set).
// Run: npm run db:import [path]   (default data/sheets-export.json, format {values: string[][]})
// Must run BEFORE the first app report: rows are inserted in sheet order so id = chronology.
// Re-running only updates already imported rows (by sheet_row).
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
// .ts extension: script runs directly in Node (type stripping), no bundler to resolve it
import { assertCanImport, buildArchiveRecords } from "./sheets-parse.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = neon(url);

const file = process.argv[2] ?? "data/sheets-export.json";
const records = buildArchiveRecords((JSON.parse(readFileSync(file, "utf8")) as { values: string[][] }).values);

const [counts] = (await sql`
  SELECT count(*) FILTER (WHERE sheet_row IS NULL)::int AS app,
         count(*) FILTER (WHERE sheet_row IS NOT NULL)::int AS archived
  FROM reports`) as { app: number; archived: number }[];
assertCanImport(counts, records.length);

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
