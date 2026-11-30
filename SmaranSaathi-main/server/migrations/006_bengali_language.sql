-- PostgreSQL cannot edit domain constraints while columns use arrays of that domain.
ALTER DOMAIN patient_language RENAME TO patient_language_six;
CREATE DOMAIN patient_language AS text CHECK (
  VALUE IN ('English', 'Tamil', 'Hindi', 'Kannada', 'Telugu', 'Malayalam', 'Bengali')
);

ALTER TABLE patients
  ALTER COLUMN preferred_language DROP DEFAULT,
  ALTER COLUMN additional_languages DROP DEFAULT,
  ALTER COLUMN preferred_language TYPE patient_language USING preferred_language::text::patient_language,
  ALTER COLUMN additional_languages TYPE patient_language[] USING additional_languages::text[]::patient_language[],
  ALTER COLUMN preferred_language SET DEFAULT 'English',
  ALTER COLUMN additional_languages SET DEFAULT '{}';

ALTER TABLE stories
  ALTER COLUMN language TYPE patient_language USING language::text::patient_language;

ALTER TABLE patient_story_preferences
  ALTER COLUMN preferred_languages DROP DEFAULT,
  ALTER COLUMN preferred_languages TYPE patient_language[] USING preferred_languages::text[]::patient_language[],
  ALTER COLUMN preferred_languages SET DEFAULT '{}';

DROP DOMAIN patient_language_six;
