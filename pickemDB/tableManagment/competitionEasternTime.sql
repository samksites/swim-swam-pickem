BEGIN;

DO $$
DECLARE
  target_column text;
BEGIN
  FOREACH target_column IN ARRAY ARRAY['entries_open', 'starts_on']
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'competitions'
        AND columns.column_name = target_column
        AND data_type = 'timestamp without time zone'
    ) THEN
      EXECUTE format(
        'ALTER TABLE competitions ALTER COLUMN %I TYPE timestamptz USING %I AT TIME ZONE %L',
        target_column, target_column, 'America/New_York'
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
