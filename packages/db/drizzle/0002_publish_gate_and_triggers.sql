-- 1) Keep updated_at correct for every write, including raw SQL from importers and workers
--    (Drizzle's $onUpdate only covers ORM updates). Sync and offline packs rely on it.
CREATE OR REPLACE FUNCTION hl_set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema
    WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_set_updated_at', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION hl_set_updated_at()',
      t || '_set_updated_at', t);
  END LOOP;
END $$;
--> statement-breakpoint

-- 2) Licence publish gate (spec §5): a book can only be published when it has a source whose
--    permission is cleared and a licence is recorded on the book or its source.
CREATE OR REPLACE FUNCTION hl_books_publish_gate() RETURNS trigger AS $$
DECLARE src record;
BEGIN
  IF NEW.status <> 'published' THEN
    RETURN NEW;
  END IF;
  IF NEW.source_id IS NULL THEN
    RAISE EXCEPTION 'publish_gate: book "%" has no source record', NEW.slug
      USING ERRCODE = 'check_violation';
  END IF;
  SELECT permission_status, license INTO src FROM sources WHERE id = NEW.source_id;
  IF src.permission_status IS DISTINCT FROM 'cleared' THEN
    RAISE EXCEPTION 'publish_gate: source permission for book "%" is %', NEW.slug,
      coalesce(src.permission_status::text, 'missing')
      USING ERRCODE = 'check_violation';
  END IF;
  IF coalesce(nullif(trim(NEW.license), ''), nullif(trim(src.license), '')) IS NULL THEN
    RAISE EXCEPTION 'publish_gate: book "%" has no licence recorded', NEW.slug
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER books_publish_gate
  BEFORE INSERT OR UPDATE OF status, source_id, license ON books
  FOR EACH ROW EXECUTE FUNCTION hl_books_publish_gate();
--> statement-breakpoint

-- 3) A source cannot lose its clearance (or its licence) while books using it are published.
CREATE OR REPLACE FUNCTION hl_sources_publish_guard() RETURNS trigger AS $$
DECLARE n integer;
BEGIN
  IF NEW.permission_status = 'cleared' AND nullif(trim(NEW.license), '') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO n FROM books
   WHERE source_id = NEW.id AND status = 'published'
     AND (NEW.permission_status <> 'cleared' OR nullif(trim(license), '') IS NULL);
  IF n > 0 THEN
    RAISE EXCEPTION 'publish_gate: source "%" still has % published book(s); unpublish them first', NEW.key, n
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER sources_publish_guard
  BEFORE UPDATE OF permission_status, license ON sources
  FOR EACH ROW EXECUTE FUNCTION hl_sources_publish_guard();
