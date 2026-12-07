-- Record the provenance and time of an explicit newsletter opt-in.
-- Existing rows have no source evidence, so they are suppressed instead of
-- being treated as consented. New signups set source and consented_at.
ALTER TABLE public.subscribers
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS consented_at timestamptz,
  ADD COLUMN IF NOT EXISTS unsubscribed_at timestamptz;

UPDATE public.subscribers
SET unsubscribed = true,
    unsubscribed_at = COALESCE(unsubscribed_at, now())
WHERE source IS DISTINCT FROM 'newsletter'
  AND unsubscribed IS DISTINCT FROM true;

UPDATE public.subscribers
SET unsubscribed_at = COALESCE(unsubscribed_at, created_at, now())
WHERE unsubscribed IS TRUE
  AND unsubscribed_at IS NULL;

CREATE INDEX IF NOT EXISTS subscribers_newsletter_status_idx
  ON public.subscribers (source, unsubscribed);
