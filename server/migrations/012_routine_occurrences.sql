CREATE TABLE routine_occurrences (
  routine_id uuid NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  state text NOT NULL CHECK (state = 'done'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (routine_id, local_date)
);
