// Sends report summary to a Telegram chat via Bot API
import { env } from "./http.js";
import type { ReportInput } from "../../shared/report.js";

// HTML parse mode: same bold look as the old n8n Markdown message, but user text can't break it
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Telegram counts length after HTML parsing (entities = 1 char), so raw text length is what matters
const MAX_EXPENSES_CHARS = 3800;

/**
 * Message text identical to the old n8n workflow:
 * expenses joined as "category:  description - amount; ...", numbers as entered.
 */
export function formatReport(r: ReportInput, endingCash: number) {
  let expenses = r.expenses
    .map((e) => `${e.category}:  ${e.description} - ${e.amount}`)
    .join("; ");
  // Telegram limit is 4096 visible chars; header lines take ~150, so cap expenses to stay safe
  if (expenses.length > MAX_EXPENSES_CHARS) {
    expenses = expenses.slice(0, MAX_EXPENSES_CHARS) + "…";
  }

  return [
    `<b>Дата:</b> ${esc(r.date)}`,
    `<b>Cумма на начало дня:</b> ${r.startingCash}`,
    `<b>Доход за день:</b> ${r.dailyIncome}`,
    `<b>Сумма на конец дня:</b> ${endingCash}`,
    `<b>Расходы:</b> ${esc(expenses)}`,
  ].join("\n");
}

export async function sendTelegram(text: string) {
  const res = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: env("TELEGRAM_CHAT_ID"),
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}: ${await res.text()}`);
}
