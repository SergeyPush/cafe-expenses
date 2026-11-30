-- Daily cash reports. Every submission is a new row (same as the old sheet), dates may repeat.
CREATE TABLE IF NOT EXISTS reports (
  id             serial PRIMARY KEY,
  report_date    date          NOT NULL,
  starting_cash  numeric(12,2) NOT NULL,
  daily_income   numeric(12,2) NOT NULL,
  total_expenses numeric(12,2) NOT NULL,  -- sum of expenses.amount
  ending_cash    numeric(12,2) NOT NULL,  -- starting_cash + daily_income - total_expenses
  created_at     timestamptz   NOT NULL DEFAULT now()
);

-- Migration for DBs created with the earlier "one report per date" schema
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_report_date_key;
ALTER TABLE reports DROP COLUMN IF EXISTS updated_at;

CREATE INDEX IF NOT EXISTS reports_report_date_idx ON reports (report_date);

-- Expense lines of a report
CREATE TABLE IF NOT EXISTS expenses (
  id          serial PRIMARY KEY,
  report_id   int           NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  category    text          NOT NULL,
  description text          NOT NULL DEFAULT '',
  amount      numeric(12,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS expenses_report_id_idx ON expenses (report_id);

-- Archive imported from Google Sheets (n8n era). Dates there are unreliable,
-- so rows are kept as-is; sheet_row preserves the real chronological order.
CREATE TABLE IF NOT EXISTS legacy_reports (
  id            serial PRIMARY KEY,
  sheet_row     int           NOT NULL UNIQUE,  -- row number in the sheet (2 = first data row)
  report_date   date          NOT NULL,         -- date as entered, may be wrong
  starting_cash numeric(12,2) NOT NULL,
  daily_income  numeric(12,2) NOT NULL,
  ending_cash   numeric(12,2) NOT NULL,         -- sheet column "Total Expences"
  expenses      jsonb         NOT NULL,         -- [{category, description, amount}] parsed from Comment
  comment_raw   text          NOT NULL,         -- original Comment text
  imported_at   timestamptz   NOT NULL DEFAULT now()
);
