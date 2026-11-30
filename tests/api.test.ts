// API route handlers with DB and Telegram mocked (no network, no real DB)
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/_lib/db.js", () => ({
  insertReport: vi.fn(),
  getLastIncome: vi.fn(),
}));
vi.mock("../api/_lib/telegram.js", async (orig) => ({
  // keep real formatReport, mock only the network call
  ...(await orig<typeof import("../api/_lib/telegram")>()),
  sendTelegram: vi.fn(),
}));

import { POST } from "../api/reports";
import { GET } from "../api/reports/last-income";
import { getLastIncome, insertReport } from "../api/_lib/db.js";
import { sendTelegram } from "../api/_lib/telegram.js";

const body = {
  date: "2026-11-30",
  startingCash: 2401,
  dailyIncome: 1000,
  expenses: [{ category: "Вода", description: "", amount: 200 }],
};

const post = (data: unknown) =>
  POST(
    new Request("http://x/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof data === "string" ? data : JSON.stringify(data),
    })
  );

beforeEach(() => {
  vi.mocked(insertReport).mockReset().mockResolvedValue({ id: 7, totalExpenses: 200, endingCash: 3201 });
  vi.mocked(sendTelegram).mockReset().mockResolvedValue(undefined);
  vi.mocked(getLastIncome).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {}); // keep test output clean
});

describe("POST /api/reports", () => {
  it("saves report, sends Telegram, returns totals", async () => {
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 7, totalExpenses: 200, endingCash: 3201 });
    expect(insertReport).toHaveBeenCalledWith(body);
    expect(sendTelegram).toHaveBeenCalledOnce();
    expect(vi.mocked(sendTelegram).mock.calls[0][0]).toContain("<b>Сумма на конец дня:</b> 3201");
  });

  it("saves before notifying", async () => {
    await post(body);
    expect(vi.mocked(insertReport).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(sendTelegram).mock.invocationCallOrder[0]
    );
  });

  it("returns 400 and saves nothing on invalid data", async () => {
    const res = await post({ ...body, startingCash: 0 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Вкажіть суму на початок дня" });
    expect(insertReport).not.toHaveBeenCalled();
    expect(sendTelegram).not.toHaveBeenCalled();
  });

  it("returns 400 on malformed JSON", async () => {
    const res = await post("{not json");
    expect(res.status).toBe(400);
    expect(insertReport).not.toHaveBeenCalled();
  });

  it("keeps the report and warns when Telegram fails", async () => {
    vi.mocked(sendTelegram).mockRejectedValue(new Error("Telegram 400"));
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: 7,
      telegramError: "Звіт збережено, але не вдалося надіслати в Telegram",
    });
  });

  it("returns 500 without notifying when DB fails", async () => {
    vi.mocked(insertReport).mockRejectedValue(new Error("db down"));
    const res = await post(body);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Помилка сервера" });
    expect(sendTelegram).not.toHaveBeenCalled();
  });

  it("disables caching", async () => {
    expect((await post(body)).headers.get("cache-control")).toBe("no-store");
  });
});

describe("GET /api/reports/last-income", () => {
  const get = () => GET(new Request("http://x/api/reports/last-income"));

  it("returns last income", async () => {
    vi.mocked(getLastIncome).mockResolvedValue({ date: "2026-11-28", dailyIncome: 399 });
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ date: "2026-11-28", dailyIncome: 399 });
  });

  it("returns null when there are no reports", async () => {
    vi.mocked(getLastIncome).mockResolvedValue(null);
    expect(await (await get()).json()).toBeNull();
  });

  it("returns 500 when DB fails", async () => {
    vi.mocked(getLastIncome).mockRejectedValue(new Error("db down"));
    expect((await get()).status).toBe(500);
  });
});
