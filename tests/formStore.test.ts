// Form store helpers: local date, empty check, v0 -> v1 draft migration
import { afterEach, describe, expect, it, vi } from "vitest";
import { isFormEmpty, migrateFormState, prefillStartingCash, todayLocal } from "../src/store/formStore";
import { DEFAULT_CATEGORY } from "../shared/report";

afterEach(() => vi.useRealTimers());

describe("todayLocal", () => {
  it("uses local (Kyiv) date, not UTC, right after midnight", () => {
    vi.useFakeTimers();
    // 00:30 in Kyiv on Nov 30 = 22:30 UTC on Nov 29; toISOString() would give the 29th
    vi.setSystemTime(new Date("2026-11-29T22:30:00Z"));
    expect(todayLocal()).toBe("2026-11-30");
  });

  it("pads month and day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-05T12:00:00Z"));
    expect(todayLocal()).toBe("2026-01-05");
  });
});

describe("isFormEmpty", () => {
  const blank = {
    formData: { date: "2026-11-30", startingCash: "", dailyIncome: "" },
    expenses: [{ id: 1, category: DEFAULT_CATEGORY, description: "", amount: "" }],
  };

  it("true for untouched form (date and category don't count)", () => {
    expect(isFormEmpty(blank)).toBe(true);
  });

  it.each([
    ["starting cash", { ...blank, formData: { ...blank.formData, startingCash: "100" } }],
    ["income", { ...blank, formData: { ...blank.formData, dailyIncome: "5" } }],
    ["expense amount", { ...blank, expenses: [{ ...blank.expenses[0], amount: "1" }] }],
    ["expense description", { ...blank, expenses: [{ ...blank.expenses[0], description: "x" }] }],
  ])("false when %s is filled", (_, state) => {
    expect(isFormEmpty(state)).toBe(false);
  });
});

describe("migrateFormState (v0 -> v1)", () => {
  it("keeps the unsent draft, drops totalExpenses, fixes old default category", () => {
    const v0 = {
      formData: { date: "2026-11-29", startingCash: "2401", totalExpenses: 0, dailyIncome: "1000" },
      expenses: [
        { id: 1, category: "Закупка Продуктов", description: "молоко", amount: "150" },
        { id: 2, category: "Таксі", description: "Юля", amount: "300" },
      ],
    };
    expect(migrateFormState(v0)).toEqual({
      formData: { date: "2026-11-29", startingCash: "2401", dailyIncome: "1000" },
      expenses: [
        { id: 1, category: DEFAULT_CATEGORY, description: "молоко", amount: "150" },
        { id: 2, category: "Таксі", description: "Юля", amount: "300" },
      ],
    });
  });

  it("falls back to a fresh form for empty / garbage storage", () => {
    for (const bad of [undefined, null, {}, { expenses: "x" }]) {
      const s = migrateFormState(bad);
      expect(s.formData).toEqual({ date: todayLocal(), startingCash: "", dailyIncome: "" });
      expect(s.expenses).toHaveLength(1);
      expect(s.expenses[0]).toMatchObject({ category: DEFAULT_CATEGORY, description: "", amount: "" });
    }
  });

  it("stringifies numeric values and fills missing expense fields", () => {
    const s = migrateFormState({ formData: { startingCash: 100 }, expenses: [{ amount: 5 }] });
    expect(s.formData.startingCash).toBe("100");
    expect(s.formData.dailyIncome).toBe("");
    expect(s.expenses[0]).toMatchObject({ category: DEFAULT_CATEGORY, description: "", amount: "5" });
    expect(typeof s.expenses[0].id).toBe("number");
  });
});

describe("prefillStartingCash", () => {
  it("fills empty field with yesterday's sum", () => {
    expect(prefillStartingCash("", 399)).toBe("399");
    expect(prefillStartingCash("  ", 1982.5)).toBe("1982.5");
  });

  it("never overwrites a value the user typed", () => {
    expect(prefillStartingCash("2401", 399)).toBe("2401");
  });

  it("leaves field empty when there is no previous sum", () => {
    expect(prefillStartingCash("", null)).toBe("");
    expect(prefillStartingCash("", 0)).toBe("");
  });
});
