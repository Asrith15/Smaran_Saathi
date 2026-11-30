CREATE DOMAIN patient_language AS text CHECK (
  VALUE IN ('English', 'Tamil', 'Hindi', 'Kannada', 'Telugu', 'Malayalam')
);

CREATE DOMAIN schedule_category AS text CHECK (
  VALUE IN ('Meals', 'Hydration', 'Activities', 'Appointments', 'Family', 'Rest', 'Medication Schedule', 'Custom')
);

CREATE DOMAIN schedule_recurrence AS text CHECK (VALUE IN ('daily', 'weekly', 'once'));

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role text NOT NULL CHECK (role IN ('admin', 'caregiver')),
  name text NOT NULL CHECK (btrim(name) <> ''),
  email text NOT NULL CHECK (btrim(email) <> ''),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, role)
);

CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  preferred_name text,
  age smallint CHECK (age BETWEEN 0 AND 130),
  gender text,
  city text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_language patient_language NOT NULL DEFAULT 'English',
  additional_languages patient_language[] NOT NULL DEFAULT '{}',
  caregiver_notes text,
  speaking_style text,
  speaking_pace text CHECK (speaking_pace IN ('Slow', 'Normal')),
  response_length text CHECK (response_length IN ('Short', 'Moderate', 'Detailed')),
  address_style text,
  favorite_topics text,
  avoid_topics text,
  text_size text NOT NULL DEFAULT 'Normal' CHECK (text_size IN ('Normal', 'Large', 'Extra Large')),
  voice_speed text NOT NULL DEFAULT 'Normal' CHECK (voice_speed IN ('Slow', 'Normal')),
  simple_interface boolean NOT NULL DEFAULT true,
  reduced_animation boolean NOT NULL DEFAULT false,
  high_contrast boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE caregiver_patient_assignments (
  caregiver_id uuid NOT NULL,
  patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  caregiver_role text NOT NULL DEFAULT 'caregiver' CHECK (caregiver_role = 'caregiver'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (caregiver_id, patient_id),
  FOREIGN KEY (caregiver_id, caregiver_role) REFERENCES users (id, role) ON DELETE CASCADE
);

CREATE INDEX caregiver_assignments_patient_idx ON caregiver_patient_assignments (patient_id);

CREATE TABLE family_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> ''),
  relationship text NOT NULL CHECK (btrim(relationship) <> ''),
  preferred_name text,
  description text,
  details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (patient_id, id)
);

CREATE TABLE family_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  family_member_id uuid,
  storage_ref text,
  category text NOT NULL CHECK (category IN ('Family', 'Celebrations', 'Everyday Moments', 'Trips', 'Custom')),
  caption text,
  details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (patient_id, family_member_id) REFERENCES family_members (patient_id, id)
    ON DELETE SET NULL (family_member_id)
);

CREATE INDEX family_photos_patient_member_idx ON family_photos (patient_id, family_member_id);

CREATE TABLE routines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text,
  category schedule_category NOT NULL,
  scheduled_time time NOT NULL,
  recurrence schedule_recurrence NOT NULL DEFAULT 'daily',
  weekdays smallint[] NOT NULL DEFAULT '{}',
  scheduled_date date,
  enabled boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  CHECK ((recurrence = 'weekly') = (cardinality(weekdays) > 0)),
  CHECK ((recurrence = 'once') = (scheduled_date IS NOT NULL))
);

CREATE INDEX routines_patient_schedule_idx ON routines (patient_id, scheduled_time, display_order);

CREATE TABLE reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text,
  category schedule_category NOT NULL,
  scheduled_time time NOT NULL,
  recurrence schedule_recurrence NOT NULL DEFAULT 'daily',
  weekdays smallint[] NOT NULL DEFAULT '{}',
  scheduled_date date,
  enabled boolean NOT NULL DEFAULT true,
  voice_enabled boolean NOT NULL DEFAULT false,
  visual_enabled boolean NOT NULL DEFAULT true,
  response_options text[] NOT NULL DEFAULT ARRAY['done', 'later', 'repeat'],
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  CHECK ((recurrence = 'weekly') = (cardinality(weekdays) > 0)),
  CHECK ((recurrence = 'once') = (scheduled_date IS NOT NULL)),
  CHECK (cardinality(response_options) > 0 AND response_options <@ ARRAY['done', 'later', 'repeat'])
);

CREATE INDEX reminders_patient_schedule_idx ON reminders (patient_id, scheduled_time);

CREATE TABLE activities (
  id text PRIMARY KEY CHECK (btrim(id) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  category text NOT NULL,
  description text NOT NULL,
  difficulty text NOT NULL DEFAULT 'easy',
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE patient_activities (
  patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  activity_id text NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  favorite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (patient_id, activity_id)
);

CREATE TABLE patient_activity_preferences (
  patient_id uuid PRIMARY KEY REFERENCES patients (id) ON DELETE CASCADE,
  preferred_categories text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid REFERENCES patients (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (btrim(title) <> ''),
  content text NOT NULL CHECK (btrim(content) <> ''),
  category text NOT NULL CHECK (category IN (
    'Nature & Gardens', 'Animals & Birds', 'Everyday Life', 'Festivals & Culture',
    'Gentle Folk Tales', 'Family-themed Fiction', 'Relaxing Bedtime Stories'
  )),
  language patient_language NOT NULL,
  minutes smallint NOT NULL CHECK (minutes BETWEEN 1 AND 60),
  duration_type text GENERATED ALWAYS AS (
    CASE WHEN minutes <= 3 THEN 'short' WHEN minutes <= 7 THEN 'medium' ELSE 'long' END
  ) STORED,
  enabled boolean NOT NULL DEFAULT true,
  illustration boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX stories_patient_idx ON stories (patient_id);
