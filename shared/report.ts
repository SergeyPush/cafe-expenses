// Shared between frontend (src/) and serverless API (api/).
// Keep it dependency-free so both bundles can import it.

// Expense categories shown in the form and accepted by the API
export const CATEGORIES = [
  "Закупка Продуктів",
  "Закупка Десертів",
  "Закупка Молока",
  "Закупка Кави",
  "Закупка Посуду",
  "ЗП, Відсоток",
  "Сендвічі, Салати",
  "Горішки, Брауні",
  "Таксі",
  "Вода",
  "Оренда",
  "Реклама",
  "Комуналка",
  "Інше",
] as const;

export const DEFAULT_CATEGORY = CATEGORIES[0];

export interface ReportExpense {
  category: string;
  description: string;
  amount: number;
}

// Payload sent by the form to POST /api/reports
export interface ReportInput {
  date: string; // YYYY-MM-DD
  startingCash: number;
  dailyIncome: number;
  expenses: ReportExpense[];
}

// Response of GET /api/reports/last-income: daily income of the most recently submitted report
// (same as the old n8n flow: last sheet row's "Daily Income", shown as "Сума за вчорашній день")
export interface LastIncome {
  date: string;
  dailyIncome: number;
}

// Response of POST /api/reports
export interface SaveReportResult {
  id: number;
  totalExpenses: number;
  endingCash: number;
  telegramError?: string; // set when report is saved but Telegram notification failed
}

// Round to cents to avoid float noise like 0.1 + 0.2
export const round2 = (n: number) => Math.round(n * 100) / 100;

export const sumExpenses = (expenses: ReportExpense[]) =>
  round2(expenses.reduce((sum, e) => sum + e.amount, 0));

// Cash left at end of day = start + income - expenses
export const calcEndingCash = (r: ReportInput) =>
  round2(r.startingCash + r.dailyIncome - sumExpenses(r.expenses));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Round-trip check: Date.parse("2026-02-31") silently rolls over to March, so compare back
export const isValidDate = (s: unknown): s is string =>
  typeof s === "string" &&
  DATE_RE.test(s) &&
  !Number.isNaN(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;

// Positive finite amount: zero is rejected (as in the original form)
const isMoney = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1e9;

/**
 * Validates untrusted input. Returns normalized report or an error message.
 * Used by the API; the form runs it too to show the same errors before sending.
 */
export function validateReport(
  input: unknown
): { ok: true; report: ReportInput } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Невірні дані" };
  const r = input as Record<string, unknown>;

  if (!isValidDate(r.date)) return { ok: false, error: "Невірна дата" };
  if (!isMoney(r.startingCash)) return { ok: false, error: "Вкажіть суму на початок дня" };
  if (!isMoney(r.dailyIncome)) return { ok: false, error: "Вкажіть прихід за день" };
  if (!Array.isArray(r.expenses) || r.expenses.length > 100)
    return { ok: false, error: "Невірний список витрат" };

  const expenses: ReportExpense[] = [];
  for (const [i, raw] of r.expenses.entries()) {
    const e = (raw ?? {}) as Record<string, unknown>;
    const row = `Витрата #${i + 1}`;
    if (typeof e.category !== "string" || !(CATEGORIES as readonly string[]).includes(e.category))
      return { ok: false, error: `${row}: невірна категорія` };
    if (!isMoney(e.amount)) return { ok: false, error: `${row}: вкажіть суму` };
    const description = typeof e.description === "string" ? e.description.trim().slice(0, 500) : "";
    expenses.push({ category: e.category, description, amount: round2(e.amount) });
  }

  return {
    ok: true,
    report: {
      date: r.date,
      startingCash: round2(r.startingCash),
      dailyIncome: round2(r.dailyIncome),
      expenses,
    },
  };
}
