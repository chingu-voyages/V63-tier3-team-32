-- Drafts may omit listing fields until publish. Postgres CHECK still
-- rejects a negative target; NULL is allowed.
ALTER TABLE public.events
  ALTER COLUMN location DROP NOT NULL,
  ALTER COLUMN target_attendance DROP NOT NULL;
