-- ============================================================
-- Migration: 20241128000001_initial_schema
-- Initial schema for the Event Planner application.
-- ============================================================

-- ======== Extensions ========

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS moddatetime;


-- ======== Enums ========

CREATE TYPE public.event_status AS ENUM ('draft', 'upcoming', 'completed');
CREATE TYPE public.event_format AS ENUM ('online', 'in_person', 'hybrid');
CREATE TYPE public.event_category AS ENUM (
  'educational', 'brand_promotion', 'tech', 'wellness_and_fitness', 'others'
);
CREATE TYPE public.registration_source AS ENUM ('email', 'social', 'referral', 'other');
CREATE TYPE public.ai_usage_type AS ENUM ('analysis', 'comparison', 'promo', 'revision');


-- ======== Tables (FK dependency order) ========

-- organizers: RLS tenant boundary; id mirrors auth.users(id)
CREATE TABLE public.organizers (
  id          uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_guest    boolean     NOT NULL,
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- events
CREATE TABLE public.events (
  id                 uuid                   PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id       uuid                   NOT NULL REFERENCES public.organizers(id) ON DELETE CASCADE,
  name               text                   NOT NULL,
  starts_at          timestamptz,
  ends_at            timestamptz,
  timezone           text                   NOT NULL,
  location           text                   NOT NULL,
  format             public.event_format    NOT NULL DEFAULT 'in_person',
  description        text,
  category           public.event_category  NOT NULL,
  target_attendance  integer                NOT NULL CHECK (target_attendance >= 0),
  registration_link  text,
  status             public.event_status    NOT NULL DEFAULT 'draft',
  ticket_price       numeric(12,2)          NOT NULL DEFAULT 0 CHECK (ticket_price >= 0),
  revenue            numeric(12,2)          CHECK (revenue >= 0),
  created_at         timestamptz            NOT NULL DEFAULT now(),
  updated_at         timestamptz            NOT NULL DEFAULT now(),
  CONSTRAINT ends_after_starts CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
  )
);

-- registrations
CREATE TABLE public.registrations (
  id               uuid                       PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id         uuid                       NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id  text                       NOT NULL,
  date             date                       NOT NULL,
  name             text                       NOT NULL,
  email_id         text,
  source           public.registration_source,
  segment          text,
  checked_in_at    timestamptz,
  created_at       timestamptz                NOT NULL DEFAULT now(),
  updated_at       timestamptz                NOT NULL DEFAULT now(),
  CONSTRAINT unique_registration_per_event UNIQUE (event_id, registration_id)
);

-- promo_briefs: at most one per event
CREATE TABLE public.promo_briefs (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id        uuid        NOT NULL REFERENCES public.events(id) ON DELETE CASCADE UNIQUE,
  date            date        NOT NULL,
  audience        text        NOT NULL,
  purpose         text        NOT NULL,
  tone            text        NOT NULL,
  call_to_action  text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- composite unique required as FK target for email_promotion
  CONSTRAINT unique_promo_brief_composite UNIQUE (event_id, id)
);

-- email_promotion
CREATE TABLE public.email_promotion (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id             uuid        NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  promo_brief_id       uuid,
  date                 date        NOT NULL,
  email_subject        text        NOT NULL,
  email_body           text        NOT NULL,
  revision_instruction text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  -- composite FK ensures the brief belongs to the same event;
  -- ON DELETE SET NULL (promo_brief_id) keeps the email but detaches the brief
  CONSTRAINT fk_email_promotion_promo_brief FOREIGN KEY (event_id, promo_brief_id)
    REFERENCES public.promo_briefs(event_id, id)
    ON DELETE SET NULL (promo_brief_id)
);

-- event_feedback
CREATE TABLE public.event_feedback (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id          uuid        NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id   text        NOT NULL,
  overall_rating    smallint    NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  highlights        text,
  would_attend_again boolean,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_feedback_per_registration UNIQUE (event_id, registration_id),
  CONSTRAINT fk_event_feedback_registration FOREIGN KEY (event_id, registration_id)
    REFERENCES public.registrations(event_id, registration_id)
    ON DELETE CASCADE
);

-- analyses: at most one per event
CREATE TABLE public.analyses (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id      uuid        NOT NULL REFERENCES public.events(id) ON DELETE CASCADE UNIQUE,
  narrative     text        NOT NULL,
  figures       jsonb       NOT NULL,
  generated_at  timestamptz NOT NULL,
  stale         boolean     NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ai_usage: append-only log; no updated_at
CREATE TABLE public.ai_usage (
  id            uuid                   PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id  uuid                   NOT NULL REFERENCES public.organizers(id) ON DELETE CASCADE,
  type          public.ai_usage_type   NOT NULL,
  created_at    timestamptz            NOT NULL DEFAULT now()
);


-- ======== updated_at Triggers (moddatetime) ========

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.organizers
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.promo_briefs
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.email_promotion
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.event_feedback
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.analyses
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);


-- ======== Business Logic Trigger Functions ========

-- Auto-create an organizer row when a new auth user is created.
-- SECURITY DEFINER so it can write to public.organizers regardless of RLS.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.organizers (id, is_guest, expires_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.is_anonymous, false),
    CASE
      WHEN COALESCE(NEW.is_anonymous, false)
        THEN now() + INTERVAL '24 hours'
      ELSE NULL
    END
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Enforce starts_at and ends_at are present before leaving draft status.
CREATE OR REPLACE FUNCTION public.check_event_draft_exit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'draft' AND NEW.status != 'draft' THEN
    IF NEW.starts_at IS NULL OR NEW.ends_at IS NULL THEN
      RAISE EXCEPTION 'event must have starts_at and ends_at set before leaving draft';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_draft_exit_requirements
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.check_event_draft_exit();

-- Prevent deletion of completed events.
CREATE OR REPLACE FUNCTION public.prevent_completed_event_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'completed' THEN
    RAISE EXCEPTION 'completed events cannot be deleted';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER enforce_no_completed_event_delete
  BEFORE DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_completed_event_delete();

-- Prevent reverting a completed event to upcoming when an analysis exists.
CREATE OR REPLACE FUNCTION public.prevent_reopen_with_analysis()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'completed' AND NEW.status = 'upcoming' THEN
    IF EXISTS (SELECT 1 FROM public.analyses WHERE event_id = NEW.id) THEN
      RAISE EXCEPTION 'cannot revert event to upcoming when an analysis exists';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_no_reopen_with_analysis
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_reopen_with_analysis();

-- Block INSERT and UPDATE on registrations for completed events.
CREATE OR REPLACE FUNCTION public.prevent_registration_write_on_complete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_status public.event_status;
BEGIN
  SELECT status INTO v_status FROM public.events WHERE id = NEW.event_id;
  IF v_status = 'completed' THEN
    RAISE EXCEPTION 'registrations for a completed event are locked';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_registration_lock_on_complete
  BEFORE INSERT OR UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_registration_write_on_complete();

-- Prevent overwriting an existing check-in timestamp with a different non-null value.
-- Clearing (setting to null) is allowed for reversal.
CREATE OR REPLACE FUNCTION public.prevent_double_checkin()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.checked_in_at IS NOT NULL
     AND NEW.checked_in_at IS NOT NULL
     AND NEW.checked_in_at != OLD.checked_in_at
  THEN
    RAISE EXCEPTION 'registration is already checked in';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_no_double_checkin
  BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_double_checkin();

-- Mark the analysis stale when key event fields change on a completed event.
CREATE OR REPLACE FUNCTION public.mark_analysis_stale_on_event_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'completed' AND (
    OLD.name               IS DISTINCT FROM NEW.name OR
    OLD.starts_at          IS DISTINCT FROM NEW.starts_at OR
    OLD.ends_at            IS DISTINCT FROM NEW.ends_at OR
    OLD.location           IS DISTINCT FROM NEW.location OR
    OLD.format             IS DISTINCT FROM NEW.format OR
    OLD.category           IS DISTINCT FROM NEW.category OR
    OLD.target_attendance  IS DISTINCT FROM NEW.target_attendance OR
    OLD.ticket_price       IS DISTINCT FROM NEW.ticket_price OR
    OLD.revenue            IS DISTINCT FROM NEW.revenue
  ) THEN
    UPDATE public.analyses SET stale = true WHERE event_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mark_analysis_stale_on_event
  AFTER UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.mark_analysis_stale_on_event_update();

-- Mark the analysis stale whenever feedback is submitted or updated.
CREATE OR REPLACE FUNCTION public.mark_analysis_stale_on_feedback()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.analyses SET stale = true WHERE event_id = NEW.event_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mark_analysis_stale_on_feedback_change
  AFTER INSERT OR UPDATE ON public.event_feedback
  FOR EACH ROW EXECUTE FUNCTION public.mark_analysis_stale_on_feedback();


-- ======== Row-Level Security ========

ALTER TABLE public.organizers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_briefs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_promotion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_feedback  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analyses      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage      ENABLE ROW LEVEL SECURITY;

-- organizers: owner can read and update their own row
CREATE POLICY "organizers_select_own" ON public.organizers
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "organizers_update_own" ON public.organizers
  FOR UPDATE USING (auth.uid() = id);

-- events: owner has full access
CREATE POLICY "events_all_own" ON public.events
  FOR ALL USING (auth.uid() = organizer_id);

-- registrations: owner through events
CREATE POLICY "registrations_all_own" ON public.registrations
  FOR ALL USING (
    auth.uid() = (SELECT organizer_id FROM public.events WHERE id = event_id)
  );

-- promo_briefs: owner through events
CREATE POLICY "promo_briefs_all_own" ON public.promo_briefs
  FOR ALL USING (
    auth.uid() = (SELECT organizer_id FROM public.events WHERE id = event_id)
  );

-- email_promotion: owner through events
CREATE POLICY "email_promotion_all_own" ON public.email_promotion
  FOR ALL USING (
    auth.uid() = (SELECT organizer_id FROM public.events WHERE id = event_id)
  );

-- event_feedback: owner can read; writes only via service_role (ADR 0002)
CREATE POLICY "event_feedback_select_own" ON public.event_feedback
  FOR SELECT USING (
    auth.uid() = (SELECT organizer_id FROM public.events WHERE id = event_id)
  );

-- analyses: owner can read; writes only via service_role
CREATE POLICY "analyses_select_own" ON public.analyses
  FOR SELECT USING (
    auth.uid() = (SELECT organizer_id FROM public.events WHERE id = event_id)
  );

-- ai_usage: no client policies; server reads and writes via service_role only
