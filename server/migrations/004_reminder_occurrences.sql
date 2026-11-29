CREATE TABLE reminder_occurrences (
  reminder_id uuid NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  state text NOT NULL CHECK (state IN ('done', 'later')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reminder_id, local_date)
);
