ALTER TABLE patients
  ADD COLUMN date_of_birth date,
  ADD COLUMN phone text NOT NULL DEFAULT '',
  ADD COLUMN email text NOT NULL DEFAULT '',
  ADD COLUMN address text NOT NULL DEFAULT '',
  ADD COLUMN emergency_contacts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN image_bytes bytea,
  ADD COLUMN image_type text,
  ADD COLUMN image_version uuid,
  ADD COLUMN profile_version integer NOT NULL DEFAULT 1,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT patients_emergency_contacts_array CHECK (jsonb_typeof(emergency_contacts) = 'array'),
  ADD CONSTRAINT patients_image_columns_consistent CHECK (
    (image_bytes IS NULL AND image_type IS NULL AND image_version IS NULL) OR
    (image_bytes IS NOT NULL AND image_type IN ('image/jpeg', 'image/png', 'image/webp') AND image_version IS NOT NULL)
  );

ALTER TABLE users
  ADD COLUMN phone text NOT NULL DEFAULT '',
  ADD COLUMN address text NOT NULL DEFAULT '',
  ADD COLUMN image_bytes bytea,
  ADD COLUMN image_type text,
  ADD COLUMN image_version uuid,
  ADD COLUMN profile_version integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT users_image_columns_consistent CHECK (
    (image_bytes IS NULL AND image_type IS NULL AND image_version IS NULL) OR
    (image_bytes IS NOT NULL AND image_type IN ('image/jpeg', 'image/png', 'image/webp') AND image_version IS NOT NULL)
  );

CREATE TABLE patient_activity_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  activity_id text NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX patient_activity_history_recent_idx
  ON patient_activity_history (patient_id, completed_at DESC);

CREATE UNIQUE INDEX family_members_patient_name_relationship_unique
  ON family_members (patient_id, lower(name), lower(relationship));
