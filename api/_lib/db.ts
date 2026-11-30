// Neon serverless Postgres client (HTTP driver — one request per query, ideal for serverless)
import { neon } from "@neondatabase/serverless";
import { env } from "./http.js";
import type { ReportInput } from "../../shared/report.js";
import { calcEndingCash, sumExpenses } from "../../shared/report.js";

export const sql = () => neon(env("DATABASE_URL"));

/**
 * Inserts a new report (expenses stored as jsonb in the same row).
 * Every submission is a separate row, like appending to the old sheet.
 */
export async function insertReport(r: ReportInput) {
  const totalExpenses = sumExpenses(r.expenses);
  const endingCash = calcEndingCash(r);

  const rows = await sql()`
    INSERT INTO reports (report_date, starting_cash, daily_income, total_expenses, ending_cash, expenses)
    VALUES (${r.date}, ${r.startingCash}, ${r.dailyIncome}, ${totalExpenses}, ${endingCash},
            ${JSON.stringify(r.expenses)}::jsonb)
    RETURNING id`;

  const row = rows[0] as { id: number };
  return { id: row.id, totalExpenses, endingCash };
}

/**
 * Daily income of the most recently submitted report — replicates old n8n behavior
 * (it returned "Daily Income" of the last appended sheet row, regardless of date).
 * Archive was imported in sheet order, so the highest id is always the latest report.
 */
export async function getLastIncome() {
  const rows = await sql()`
    SELECT to_char(report_date, 'YYYY-MM-DD') AS date, daily_income::float8 AS "dailyIncome"
    FROM reports
    ORDER BY id DESC
    LIMIT 1`;
  const row = rows[0] as { date: string; dailyIncome: number } | undefined;
  return row ? { date: row.date, dailyIncome: row.dailyIncome } : null;
}
