// DB layer with the Neon driver mocked: checks what is sent to Postgres, not the SQL engine itself
import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake `neon(url)` -> tagged template that records calls and returns queued rows
const calls: { text: string; values: unknown[] }[] = [];
let nextRows: unknown[] = [];
vi.mock("@neondatabase/serverless", () => ({
  neon: vi.fn(() => (strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ text: strings.join("?"), values });
    return Promise.resolve(nextRows);
  }),
}));

import { neon } from "@neondatabase/serverless";
import { getLastIncome, insertReport } from "../api/_lib/db";

const report = {
  date: "2026-11-30",
  startingCash: 399,
  dailyIncome: 1200,
  expenses: [
    { category: "Вода", description: "", amount: 200 },
    { category: "Таксі", description: "Юля", amount: 0.1 },
  ],
};

beforeEach(() => {
  calls.length = 0;
  nextRows = [];
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

describe("insertReport", () => {
  it("inserts one row with computed totals and expenses as JSON", async () => {
    nextRows = [{ id: 391 }];
    const res = await insertReport(report);

    expect(res).toEqual({ id: 391, totalExpenses: 200.1, endingCash: 1398.9 });
    expect(calls).toHaveLength(1); // single statement, no separate expenses table
    const { text, values } = calls[0];
    expect(text).toMatch(/INSERT INTO reports/);
    expect(text).toMatch(/::jsonb/);
    expect(text).not.toMatch(/sheet_row/); // app reports never get archive fields
    expect(values).toEqual(["2026-11-30", 399, 1200, 200.1, 1398.9, JSON.stringify(report.expenses)]);
  });

  it("sends empty array for a report without expenses", async () => {
    nextRows = [{ id: 1 }];
    await insertReport({ ...report, expenses: [] });
    expect(calls[0].values.at(-1)).toBe("[]");
  });

  it("uses DATABASE_URL", async () => {
    nextRows = [{ id: 1 }];
    await insertReport(report);
    expect(neon).toHaveBeenCalledWith("postgres://test");
  });

  it("throws when DATABASE_URL is missing", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(insertReport(report)).rejects.toThrow("Missing env var DATABASE_URL");
  });
});

describe("getLastIncome", () => {
  it("takes the row with the highest id (archive imported in sheet order)", async () => {
    nextRows = [{ date: "2026-11-28", dailyIncome: 399 }];
    expect(await getLastIncome()).toEqual({ date: "2026-11-28", dailyIncome: 399 });
    expect(calls[0].text).toMatch(/ORDER BY id DESC\s+LIMIT 1/);
    expect(calls[0].text).not.toMatch(/report_date DESC/); // dates repeat, can't order by them
  });

  it("returns null for an empty table", async () => {
    nextRows = [];
    expect(await getLastIncome()).toBeNull();
  });
});
