CREATE TABLE caregiver_passkeys (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key bytea NOT NULL,
  counter bigint NOT NULL CHECK (counter BETWEEN 0 AND 4294967295),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX caregiver_passkeys_user_idx ON caregiver_passkeys(user_id);
