CREATE FUNCTION notify_patient_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_data jsonb;
  patient_id text;
  caregiver_id text;
BEGIN
  row_data := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  patient_id := COALESCE(row_data->>'patient_id', row_data->>'id');
  caregiver_id := row_data->>'caregiver_id';
  PERFORM pg_notify('smaran_changes', json_build_object(
    'patientId', patient_id,
    'caregiverId', caregiver_id,
    'table', TG_TABLE_NAME
  )::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION notify_user_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_data jsonb;
BEGIN
  row_data := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  PERFORM pg_notify('smaran_changes', json_build_object(
    'userId', row_data->>'id',
    'table', TG_TABLE_NAME
  )::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOR table_name IN
    SELECT DISTINCT c.table_name
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.column_name = 'patient_id'
      AND c.table_name NOT IN ('caregiver_patient_assignments')
  LOOP
    EXECUTE format(
      'CREATE TRIGGER smaran_patient_change AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION notify_patient_change()',
      table_name
    );
  END LOOP;

  CREATE TRIGGER smaran_patient_profile_change
    AFTER UPDATE ON patients
    FOR EACH ROW EXECUTE FUNCTION notify_patient_change();

  CREATE TRIGGER smaran_assignment_change
    AFTER INSERT OR UPDATE OR DELETE ON caregiver_patient_assignments
    FOR EACH ROW EXECUTE FUNCTION notify_patient_change();

  CREATE TRIGGER smaran_user_change
    AFTER UPDATE OR DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION notify_user_change();
END;
$$;
