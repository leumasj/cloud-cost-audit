-- Remove old private, unpaid audit records after 90 days of inactivity.
-- Paid and user-published audits are retained. Any audit referenced by a
-- delivery job is retained to protect fulfillment and order history.
CREATE OR REPLACE FUNCTION public.cleanup_expired_audits()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count integer;
BEGIN
  UPDATE public.subscribers AS subscriber
  SET last_audit_id = NULL
  WHERE subscriber.last_audit_id IN (
    SELECT audit.id
    FROM public.audits AS audit
    WHERE GREATEST(audit.created_at, COALESCE(audit.updated_at, audit.created_at))
        < now() - interval '90 days'
      AND audit.blueprint_paid IS DISTINCT FROM TRUE
      AND audit.is_public IS DISTINCT FROM TRUE
      AND audit.public_display IS DISTINCT FROM TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.delivery_queue AS delivery
        WHERE delivery.product_type NOT IN ('followup_email', 'abandoned_audit_email')
          AND (
            delivery.metadata->>'sessionId' = audit.session_id
            OR lower(delivery.email) = lower(audit.email)
          )
      )
  );

  DELETE FROM public.audits AS audit
  WHERE GREATEST(audit.created_at, COALESCE(audit.updated_at, audit.created_at))
      < now() - interval '90 days'
    AND audit.blueprint_paid IS DISTINCT FROM TRUE
    AND audit.is_public IS DISTINCT FROM TRUE
    AND audit.public_display IS DISTINCT FROM TRUE
    AND NOT EXISTS (
      SELECT 1
      FROM public.delivery_queue AS delivery
      WHERE delivery.product_type NOT IN ('followup_email', 'abandoned_audit_email')
        AND (
          delivery.metadata->>'sessionId' = audit.session_id
          OR lower(delivery.email) = lower(audit.email)
        )
    );

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_audits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_audits() TO service_role;
