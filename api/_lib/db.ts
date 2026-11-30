// Neon serverless Postgres client (HTTP driver — one request per query, ideal for serverless)
import { neon } from "@neondatabase/serverless";
import { env } from "./http.js";
import type { ReportInput } from "../../shared/report.js";
import { calcEndingCash, sumExpenses } from "../../shared/report.js";

export const sql = () => neon(env("DATABASE_URL"));

/**
 * Inserts a new report with its expenses. Every submission is a separate row,
 * like appending to the old sheet. Single statement, so the write is atomic.
 */
export async function insertReport(r: ReportInput) {
  const totalExpenses = sumExpenses(r.expenses);
  const endingCash = calcEndingCash(r);

  const rows = await sql()`
    WITH r AS (
      INSERT INTO reports (report_date, starting_cash, daily_income, total_expenses, ending_cash)
      VALUES (${r.date}, ${r.startingCash}, ${r.dailyIncome}, ${totalExpenses}, ${endingCash})
      RETURNING id
    ),
    i AS (
      INSERT INTO expenses (report_id, category, description, amount)
      SELECT (SELECT id FROM r), e.category, e.description, e.amount
      FROM jsonb_to_recordset(${JSON.stringify(r.expenses)}::jsonb)
        AS e(category text, description text, amount numeric)
    )
    SELECT id FROM r`;

  const row = rows[0] as { id: number };
  return { id: row.id, totalExpenses, endingCash };
}

/**
 * Daily income of the most recently submitted report — replicates old n8n behavior
 * (it returned "Daily Income" of the last appended sheet row, regardless of date).
 * "Most recent" = last inserted (id), same as the last appended sheet row.
 * Falls back to the last row of the Sheets archive until the first new report exists.
 */
export async function getLastIncome() {
  const rows = await sql()`
    (SELECT to_char(report_date, 'YYYY-MM-DD') AS date, daily_income::float8 AS "dailyIncome", 1 AS prio
     FROM reports
     ORDER BY id DESC
     LIMIT 1)
    UNION ALL
    (SELECT to_char(report_date, 'YYYY-MM-DD'), daily_income::float8, 2
     FROM legacy_reports
     ORDER BY sheet_row DESC
     LIMIT 1)
    ORDER BY prio
    LIMIT 1`;
  const row = rows[0] as { date: string; dailyIncome: number } | undefined;
  return row ? { date: row.date, dailyIncome: row.dailyIncome } : null;
}
