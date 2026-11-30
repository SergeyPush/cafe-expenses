// Frontend client for our own /api (Vercel Functions)
import type { LastIncome, ReportInput, SaveReportResult } from "../../shared/report";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Помилка ${res.status}`);
  return data as T;
}

// Daily income of the last submitted report; null if none
export const fetchLastIncome = () => request<LastIncome | null>("/api/reports/last-income");

export const submitReport = (report: ReportInput) =>
  request<SaveReportResult & { telegramError?: string }>("/api/reports", {
    method: "POST",
    body: JSON.stringify(report),
  });
