// Parsing of old Google Sheets rows (cases taken from the real export)
import { describe, expect, it } from "vitest";
import { num, parseComment } from "../scripts/sheets-parse";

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
