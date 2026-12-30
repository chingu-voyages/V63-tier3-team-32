-- Shared audience list (same labels as PROMO_AUDIENCES). Used for who we
-- targeted (promo_briefs.audience) and who signed up (registrations.segment).
-- Convert in ALTER ... USING so completed-event registration locks are not hit.
-- Existing values match ignoring case and surrounding spaces.
-- Unmatched segments become unknown (NULL). Unmatched audiences become
-- 'General Public & Communities' because promo_briefs.audience is required.

CREATE TYPE public.audience AS ENUM (
  'Working Professionals',
  'Students & Academicians',
  'Entrepreneurs & Business Leaders',
  'Arts, Music & Entertainment Enthusiasts',
  'Lifestyle & Hobby Enthusiasts',
  'General Public & Communities'
);

ALTER TABLE public.registrations
  ALTER COLUMN segment TYPE public.audience
  USING (
    CASE lower(btrim(segment))
      WHEN 'working professionals' THEN 'Working Professionals'::public.audience
      WHEN 'students & academicians' THEN 'Students & Academicians'::public.audience
      WHEN 'entrepreneurs & business leaders' THEN 'Entrepreneurs & Business Leaders'::public.audience
      WHEN 'arts, music & entertainment enthusiasts' THEN 'Arts, Music & Entertainment Enthusiasts'::public.audience
      WHEN 'lifestyle & hobby enthusiasts' THEN 'Lifestyle & Hobby Enthusiasts'::public.audience
      WHEN 'general public & communities' THEN 'General Public & Communities'::public.audience
      ELSE NULL
    END
  );

ALTER TABLE public.promo_briefs
  ALTER COLUMN audience TYPE public.audience
  USING (
    CASE lower(btrim(audience))
      WHEN 'working professionals' THEN 'Working Professionals'::public.audience
      WHEN 'students & academicians' THEN 'Students & Academicians'::public.audience
      WHEN 'entrepreneurs & business leaders' THEN 'Entrepreneurs & Business Leaders'::public.audience
      WHEN 'arts, music & entertainment enthusiasts' THEN 'Arts, Music & Entertainment Enthusiasts'::public.audience
      WHEN 'lifestyle & hobby enthusiasts' THEN 'Lifestyle & Hobby Enthusiasts'::public.audience
      ELSE 'General Public & Communities'::public.audience
    END
  );

-- email_promotion.sent_date records when the organizer marked the email sent.
-- NULL means the promotion is still a draft. Distinct from promo_briefs.date
-- (planned send) and registrations.date (attendee add day).
-- No earlier code writes to this table, so social_caption needs no backfill.

ALTER TABLE public.email_promotion
  RENAME COLUMN date TO sent_date;

ALTER TABLE public.email_promotion
  ALTER COLUMN sent_date DROP NOT NULL,
  ALTER COLUMN sent_date TYPE timestamptz
    USING (sent_date::timestamp AT TIME ZONE 'UTC'),
  ADD COLUMN social_caption text NOT NULL;
