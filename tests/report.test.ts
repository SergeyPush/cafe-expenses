// Shared money logic and validation used by both the form and the API
import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  DEFAULT_CATEGORY,
  calcEndingCash,
  isValidDate,
  round2,
  sumExpenses,
  validateReport,
} from "../shared/report";

// Minimal valid payload; tests override single fields
const valid = () => ({
  date: "2026-11-28",
  startingCash: 2423,
  dailyIncome: 399,
  expenses: [
    { category: "Вода", description: "", amount: 200 },
    { category: "ЗП, Відсоток", description: "", amount: 221 },
  ],
});

describe("round2 / sumExpenses / calcEndingCash", () => {
  it("rounds to cents and removes float noise", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005 * 1000) / 1000).toBeCloseTo(1.005);
    expect(round2(10)).toBe(10);
  });

  it("sums expenses", () => {
    expect(sumExpenses(valid().expenses)).toBe(421);
    expect(sumExpenses([])).toBe(0);
    expect(sumExpenses([{ category: "Вода", description: "", amount: 0.1 }, { category: "Вода", description: "", amount: 0.2 }])).toBe(0.3);
  });

  it("ending cash = start + income - expenses (matches real sheet row 2026-11-28)", () => {
    expect(calcEndingCash(valid())).toBe(2401);
  });

  it("ending cash can be negative", () => {
    expect(calcEndingCash({ ...valid(), startingCash: 10, dailyIncome: 10 })).toBe(-401);
  });
});

describe("isValidDate", () => {
  it.each(["2026-11-30", "2024-02-29", "2000-01-01"])("accepts %s", (d) => {
    expect(isValidDate(d)).toBe(true);
  });

  it.each([
    ["non-existent day (rolls over in Date.parse)", "2026-02-31"],
    ["non-leap Feb 29", "2026-02-29"],
    ["month 13", "2026-13-01"],
    ["wrong format", "30.11.2026"],
    ["with time", "2026-11-30T00:00"],
    ["empty", ""],
  ])("rejects %s", (_, d) => {
    expect(isValidDate(d)).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(isValidDate(null)).toBe(false);
    expect(isValidDate(20261130)).toBe(false);
  });
});

describe("validateReport", () => {
  it("accepts a valid report", () => {
    const r = validateReport(valid());
    expect(r).toEqual({ ok: true, report: valid() });
  });

  it("accepts a report without expenses", () => {
    expect(validateReport({ ...valid(), expenses: [] }).ok).toBe(true);
  });

  it("rounds amounts and trims descriptions", () => {
    const r = validateReport({
      ...valid(),
      startingCash: 100.004,
      expenses: [{ category: "Інше", description: "  пакети  ", amount: 10.555 }],
    });
    expect(r.ok && r.report.startingCash).toBe(100);
    expect(r.ok && r.report.expenses[0]).toEqual({ category: "Інше", description: "пакети", amount: 10.56 });
  });

  it("caps description length at 500", () => {
    const r = validateReport({ ...valid(), expenses: [{ category: "Інше", description: "x".repeat(600), amount: 1 }] });
    expect(r.ok && r.report.expenses[0].description).toHaveLength(500);
  });

  it("treats missing description as empty", () => {
    const r = validateReport({ ...valid(), expenses: [{ category: "Інше", amount: 1 }] });
    expect(r.ok && r.report.expenses[0].description).toBe("");
  });

  it.each([
    ["null body", null, "Невірні дані"],
    ["string body", "x", "Невірні дані"],
    ["bad date", { ...valid(), date: "2026-02-31" }, "Невірна дата"],
    ["zero starting cash", { ...valid(), startingCash: 0 }, "Вкажіть суму на початок дня"],
    ["negative starting cash", { ...valid(), startingCash: -5 }, "Вкажіть суму на початок дня"],
    ["NaN starting cash (empty field)", { ...valid(), startingCash: NaN }, "Вкажіть суму на початок дня"],
    ["string starting cash", { ...valid(), startingCash: "100" }, "Вкажіть суму на початок дня"],
    ["zero income", { ...valid(), dailyIncome: 0 }, "Вкажіть прихід за день"],
    ["Infinity income", { ...valid(), dailyIncome: Infinity }, "Вкажіть прихід за день"],
    ["absurdly large income", { ...valid(), dailyIncome: 1e9 }, "Вкажіть прихід за день"],
    ["expenses not array", { ...valid(), expenses: {} }, "Невірний список витрат"],
    ["too many expenses", { ...valid(), expenses: Array(101).fill(valid().expenses[0]) }, "Невірний список витрат"],
  ])("rejects %s", (_, input, error) => {
    expect(validateReport(input)).toEqual({ ok: false, error });
  });

  it("rejects expense with unknown category (incl. old Russian default)", () => {
    const r = validateReport({ ...valid(), expenses: [{ category: "Закупка Продуктов", description: "", amount: 1 }] });
    expect(r).toEqual({ ok: false, error: "Витрата #1: невірна категорія" });
  });

  it("rejects zero / empty expense amount and reports row number", () => {
    const zero = { ...valid(), expenses: [valid().expenses[0], { category: "Вода", description: "", amount: 0 }] };
    expect(validateReport(zero)).toEqual({ ok: false, error: "Витрата #2: вкажіть суму" });
    const empty = { ...valid(), expenses: [{ category: "Вода", description: "x", amount: NaN }] };
    expect(validateReport(empty)).toEqual({ ok: false, error: "Витрата #1: вкажіть суму" });
  });

  it("rejects null expense item without throwing", () => {
    expect(validateReport({ ...valid(), expenses: [null] })).toEqual({ ok: false, error: "Витрата #1: невірна категорія" });
  });

  it("drops unknown extra fields", () => {
    const r = validateReport({ ...valid(), totalExpenses: 999, hack: true });
    expect(r.ok && Object.keys(r.report).sort()).toEqual(["dailyIncome", "date", "expenses", "startingCash"]);
  });
});

describe("CATEGORIES", () => {
  it("default category is in the list", () => {
    expect(CATEGORIES).toContain(DEFAULT_CATEGORY);
  });
});
