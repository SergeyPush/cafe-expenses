-- All cash reports in one table: archive imported from Google Sheets + reports sent from the app.
-- Every submission is a new row; dates may repeat (staff sometimes send yesterday's and today's
-- report one after another without changing the date). id order = real chronological order.
CREATE TABLE IF NOT EXISTS reports (
  id             serial PRIMARY KEY,
  report_date    date          NOT NULL,         -- as entered; may be wrong in the archive
  starting_cash  numeric(12,2) NOT NULL,
  daily_income   numeric(12,2) NOT NULL,
  total_expenses numeric(12,2) NOT NULL,         -- sum of expenses[].amount
  ending_cash    numeric(12,2) NOT NULL,         -- starting_cash + daily_income - total_expenses
  expenses       jsonb         NOT NULL DEFAULT '[]',  -- [{category, description, amount}]
  -- Archive-only fields (NULL for reports sent from the app)
  sheet_row      int           UNIQUE,           -- row number in the old sheet (2 = first data row)
  comment_raw    text,                           -- original "Comment" cell text
  created_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_report_date_idx ON reports (report_date);
