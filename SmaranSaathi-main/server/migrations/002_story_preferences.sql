CREATE TABLE patient_story_preferences (
  patient_id uuid PRIMARY KEY REFERENCES patients (id) ON DELETE CASCADE,
  preferred_categories text[] NOT NULL DEFAULT '{}',
  preferred_languages patient_language[] NOT NULL DEFAULT '{}',
  disabled_story_ids uuid[] NOT NULL DEFAULT '{}',
  favorite_story_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
