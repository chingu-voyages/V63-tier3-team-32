-- Prevent inserting an analysis unless the linked event is completed.
CREATE OR REPLACE FUNCTION public.check_analysis_event_completed()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_status public.event_status;
BEGIN
  SELECT status INTO v_status FROM public.events WHERE id = NEW.event_id;
  IF v_status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'analyses can only be created for completed events';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_analysis_event_completed
  BEFORE INSERT ON public.analyses
  FOR EACH ROW EXECUTE FUNCTION public.check_analysis_event_completed();
