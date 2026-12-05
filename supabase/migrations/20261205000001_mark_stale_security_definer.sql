-- Organizers cannot update analyses, so row-level security silently skipped the
-- stale flag when they edited a completed event. Run the trigger function as its
-- owner instead.
ALTER FUNCTION public.mark_analysis_stale_on_event_update()
  SECURITY DEFINER
  SET search_path = public;
