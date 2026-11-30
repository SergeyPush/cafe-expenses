// POST /api/reports — validate, save to Neon, notify Telegram
import { error, handle, json } from "./_lib/http.js";
import { insertReport } from "./_lib/db.js";
import { formatReport, sendTelegram } from "./_lib/telegram.js";
import { validateReport } from "../shared/report.js";
import type { SaveReportResult } from "../shared/report.js";

export const POST = handle(async (req) => {
  const body = await req.json().catch(() => null);
  const v = validateReport(body);
  if (!v.ok) return error(v.error, 400);

  // DB is the source of truth: save first, then notify
  const saved = await insertReport(v.report);

  // Telegram failure must not lose the report — it's already saved, so just report a warning
  let telegramError: string | undefined;
  try {
    await sendTelegram(formatReport(v.report, saved.endingCash));
  } catch (e) {
    console.error(e);
    telegramError = "Звіт збережено, але не вдалося надіслати в Telegram";
  }

  return json({ ...saved, telegramError } satisfies SaveReportResult & { telegramError?: string });
});
