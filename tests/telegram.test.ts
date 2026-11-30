// Telegram message format (must match the old n8n message) and Bot API call
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatReport, sendTelegram } from "../api/_lib/telegram";

const report = {
  date: "2026-11-28",
  startingCash: 2423,
  dailyIncome: 399,
  expenses: [
    { category: "Вода", description: "", amount: 200 },
    { category: "ЗП, Відсоток", description: "", amount: 221 },
  ],
};

describe("formatReport", () => {
  it("matches the old n8n message layout", () => {
    expect(formatReport(report, 2401)).toBe(
      [
        "<b>Дата:</b> 2026-11-28",
        "<b>Cумма на начало дня:</b> 2423",
        "<b>Доход за день:</b> 399",
        "<b>Сумма на конец дня:</b> 2401",
        "<b>Расходы:</b> Вода:   - 200; ЗП, Відсоток:   - 221",
      ].join("\n")
    );
  });

  it("joins expenses as 'category:  description - amount'", () => {
    const text = formatReport(
      { ...report, expenses: [{ category: "Таксі", description: "Юля", amount: 350 }] },
      0
    );
    expect(text).toContain("<b>Расходы:</b> Таксі:  Юля - 350");
  });

  it("keeps decimals as entered", () => {
    expect(formatReport({ ...report, dailyIncome: 1982.5 }, 5064.5)).toContain("Доход за день:</b> 1982.5");
  });

  it("escapes HTML in user text so Telegram doesn't reject the message", () => {
    const text = formatReport(
      { ...report, expenses: [{ category: "Інше", description: "<b>Coca & Cola</b>", amount: 1 }] },
      0
    );
    expect(text).toContain("&lt;b&gt;Coca &amp; Cola&lt;/b&gt;");
    expect(text).not.toContain("<b>Coca");
  });

  it("works with no expenses", () => {
    expect(formatReport({ ...report, expenses: [] }, 2822)).toMatch(/<b>Расходы:<\/b> $/);
  });

  it("truncates huge expense lists below Telegram 4096 limit", () => {
    const expenses = Array.from({ length: 100 }, () => ({ category: "Інше", description: "x".repeat(500), amount: 1 }));
    const text = formatReport({ ...report, expenses }, 0);
    // Telegram counts visible chars: strip tags for the check
    expect(text.replace(/<\/?b>/g, "").length).toBeLessThan(4096);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("sendTelegram", () => {
  beforeEach(() => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    vi.stubEnv("TELEGRAM_CHAT_ID", "-100");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("posts HTML message to the chat", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await sendTelegram("hi");
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    expect(JSON.parse(String(init?.body))).toMatchObject({ chat_id: "-100", text: "hi", parse_mode: "HTML" });
  });

  it("throws with Telegram's error text on failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("chat not found", { status: 400 }));
    await expect(sendTelegram("hi")).rejects.toThrow("Telegram 400: chat not found");
  });

  it("throws if env is missing", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    await expect(sendTelegram("hi")).rejects.toThrow("Missing env var TELEGRAM_BOT_TOKEN");
  });
});
