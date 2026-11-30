// Parsing of old Google Sheets rows (cases taken from the real export)
import { describe, expect, it } from "vitest";
import { SHEET_HEADER, assertCanImport, buildArchiveRecords, num, parseComment } from "../scripts/sheets-parse";

describe("num", () => {
  it("parses dot and comma decimals", () => {
    expect(num("3728.5")).toBe(3728.5);
    expect(num("3728,5")).toBe(3728.5);
    expect(num(" 800 ")).toBe(800);
  });

  it("returns NaN for empty / garbage instead of 0", () => {
    expect(num("")).toBeNaN();
    expect(num("   ")).toBeNaN();
    expect(num("null")).toBeNaN();
  });
});

describe("parseComment", () => {
  it("parses multiple expenses", () => {
    expect(parseComment("Вода:   - 200; Сендвічі, Салати:   - 1631; Закупка Десертів:  Макаруни  - 645")).toEqual([
      { category: "Вода", description: "", amount: 200 },
      { category: "Сендвічі, Салати", description: "", amount: 1631 },
      { category: "Закупка Десертів", description: "Макаруни", amount: 645 },
    ]);
  });

  it("keeps old Russian categories as-is", () => {
    expect(parseComment("Закупка Продуктов:  Вода - 195; На руки:  %дарина - 333")).toEqual([
      { category: "Закупка Продуктов", description: "Вода", amount: 195 },
      { category: "На руки", description: "%дарина", amount: 333 },
    ]);
  });

  it("skips '- null' parts from empty form rows", () => {
    expect(parseComment("Таксі:  Юля - 250; Закупка Продуктів:   - null")).toEqual([
      { category: "Таксі", description: "Юля", amount: 250 },
    ]);
  });

  it("skips parts with empty amount instead of turning them into 0", () => {
    expect(parseComment("Вода:   - ")).toEqual([]);
  });

  it("uses the last ' - ' so descriptions may contain dashes", () => {
    expect(parseComment("Інше:  Пакети - тряпки - 145")).toEqual([
      { category: "Інше", description: "Пакети - тряпки", amount: 145 },
    ]);
  });

  it("keeps commas in descriptions (only '; ' separates expenses)", () => {
    expect(parseComment("Закупка Продуктів:  Лимони, Безлактозне молоко - 195")).toEqual([
      { category: "Закупка Продуктів", description: "Лимони, Безлактозне молоко", amount: 195 },
    ]);
  });

  it("handles decimal comma in amount", () => {
    expect(parseComment("Вода:   - 12,5")).toEqual([{ category: "Вода", description: "", amount: 12.5 }]);
  });

  it("returns [] for empty comment and skips malformed parts", () => {
    expect(parseComment("")).toEqual([]);
    expect(parseComment("   ")).toEqual([]);
    expect(parseComment("no colon - 5; Вода:   - 10")).toEqual([{ category: "Вода", description: "", amount: 10 }]);
    expect(parseComment("Вода: no dash")).toEqual([]);
  });
});

describe("buildArchiveRecords", () => {
  const header = SHEET_HEADER;
  // Real rows from the export: decimal comma, and a "- null" part from an empty form row
  const commaRow = ["2025-11-22", "4190", "3728,5", "4856,5", "Сендвічі, Салати:   - 1440; Інше:  Доставка нова пошта(чай)  - 125; Інше:  Чай  - 130; Інше:  Квіти  - 350; Вода:   - 210; Інше:  Серветки  - 40; ЗП, Відсоток:   - 767"];
  const nullRow = ["2025-12-03", "9196", "2668", "10014", "Таксі:  Юля - 250; Закупка Продуктів:  Гарячий шоколад, чаї - 700; Інше:  Мусорні пакети, тряпки  - 145; Вода:   - 210; ЗП, Відсоток:   - 350; Закупка Продуктів:  Лимони, Безлактозне молоко - 195; Закупка Продуктів:   - null"];
  const rows = [commaRow, ["2026-11-28", "2423", "399", "2401", "Вода:   - 200; ЗП, Відсоток:   - 221"]];

  it("builds records in sheet order with sheet_row starting at 2", () => {
    const recs = buildArchiveRecords([header, ...rows]);
    expect(recs.map((r) => r.sheet_row)).toEqual([2, 3]);
    expect(recs[1]).toEqual({
      sheet_row: 3,
      report_date: "2026-11-28",
      starting_cash: 2423,
      daily_income: 399,
      total_expenses: 421,
      ending_cash: 2401,
      expenses: [
        { category: "Вода", description: "", amount: 200 },
        { category: "ЗП, Відсоток", description: "", amount: 221 },
      ],
      comment_raw: "Вода:   - 200; ЗП, Відсоток:   - 221",
    });
  });

  it("parses decimal comma in money columns", () => {
    const [r] = buildArchiveRecords([header, commaRow]);
    expect(r.daily_income).toBe(3728.5);
    expect(r.ending_cash).toBe(4856.5);
    expect(r.expenses).toHaveLength(7);
    expect(r.total_expenses).toBe(3062);
    // archive is consistent: start + income - expenses = ending
    expect(r.starting_cash + r.daily_income - r.total_expenses).toBe(r.ending_cash);
  });

  it("skips '- null' part when summing expenses", () => {
    const [r] = buildArchiveRecords([header, nullRow]);
    expect(r.expenses).toHaveLength(6);
    expect(r.total_expenses).toBe(1850);
    expect(r.starting_cash + r.daily_income - r.total_expenses).toBe(r.ending_cash);
    expect(r.comment_raw).toContain("- null"); // raw text kept as-is
  });

  it("handles empty comment as no expenses", () => {
    const [r] = buildArchiveRecords([header, ["2026-01-01", "100", "50", "150", ""]]);
    expect(r).toMatchObject({ expenses: [], total_expenses: 0, comment_raw: "" });
  });

  it("handles missing comment cell (Sheets API drops trailing empty cells)", () => {
    const [r] = buildArchiveRecords([header, ["2026-01-01", "100", "50", "150"]]);
    expect(r).toMatchObject({ expenses: [], comment_raw: "" });
  });

  it("rounds expense total to cents", () => {
    const [r] = buildArchiveRecords([header, ["2026-01-01", "1", "1", "1.7", "Вода:   - 0,1; Вода:   - 0,2"]]);
    expect(r.total_expenses).toBe(0.3);
  });

  it("throws on unexpected header", () => {
    expect(() => buildArchiveRecords([["Date", "Start"], ...rows])).toThrow("Unexpected header");
    expect(() => buildArchiveRecords([])).toThrow("Unexpected header");
  });

  it("throws when there are no data rows", () => {
    expect(() => buildArchiveRecords([header])).toThrow("No data rows");
  });

  it("throws listing all bad rows (bad date, empty or non-numeric money)", () => {
    expect(() =>
      buildArchiveRecords([
        header,
        rows[1],
        ["30.11.2026", "1", "1", "1", ""], // row 3: wrong date format
        ["2026-11-30", "", "1", "1", ""], // row 4: empty starting cash
        ["2026-11-30", "1", "abc", "1", ""], // row 5: garbage income
      ])
    ).toThrow("Bad rows: 3, 4, 5");
  });
});

describe("assertCanImport", () => {
  it("allows first import into empty table", () => {
    expect(() => assertCanImport({ app: 0, archived: 0 }, 390)).not.toThrow();
  });

  it("allows re-running import (updates existing archive rows)", () => {
    expect(() => assertCanImport({ app: 5, archived: 390 }, 390)).not.toThrow();
  });

  it("allows adding archive rows while there are no app reports yet", () => {
    expect(() => assertCanImport({ app: 0, archived: 100 }, 390)).not.toThrow();
  });

  it("refuses adding archive rows after app reports exist", () => {
    expect(() => assertCanImport({ app: 1, archived: 0 }, 390)).toThrow("would break id order");
    expect(() => assertCanImport({ app: 2, archived: 389 }, 390)).toThrow("2 app reports");
  });
});
