-- Governed application documents reuse trust_records and its existing forced tenant/workspace RLS.
-- The approval, consumption and version facts are immutable even for a scoped application writer.
CREATE FUNCTION product_document_mutation_boundary() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.collection IN ('configurationVersions','configurationTransitions','configurationApplications','refundApprovals','refundConsumptions','marketingFormUses','conversionEvents') THEN
    RAISE EXCEPTION 'PRODUCT_HISTORY_IS_APPEND_ONLY';
  END IF;
  IF OLD.collection = 'refundRequests' THEN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'REFUND_REQUEST_IS_NOT_DELETABLE'; END IF;
    IF (OLD.payload - ARRAY['status','approvedBy','providerRefundId']) IS DISTINCT FROM (NEW.payload - ARRAY['status','approvedBy','providerRefundId']) THEN
      RAISE EXCEPTION 'REFUND_AUTHORIZATION_FACTS_IMMUTABLE';
    END IF;
    IF NOT ((OLD.payload->>'status' = 'REQUESTED' AND NEW.payload->>'status' = 'APPROVED') OR
            (OLD.payload->>'status' = 'APPROVED' AND NEW.payload->>'status' = 'SUBMITTING') OR
            (OLD.payload->>'status' = 'SUBMITTING' AND NEW.payload->>'status' = 'SUBMITTED')) THEN
      RAISE EXCEPTION 'REFUND_STATE_TRANSITION_INVALID';
    END IF;
    IF NEW.payload->>'approvedBy' IS NULL OR NEW.payload->>'approvedBy' = NEW.payload->>'requestedBy' THEN
      RAISE EXCEPTION 'REFUND_INDEPENDENT_APPROVAL_REQUIRED';
    END IF;
    IF OLD.payload->>'approvedBy' IS NOT NULL AND OLD.payload->>'approvedBy' IS DISTINCT FROM NEW.payload->>'approvedBy' THEN
      RAISE EXCEPTION 'REFUND_APPROVER_IMMUTABLE';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER product_document_history_boundary BEFORE UPDATE OR DELETE ON trust_records
FOR EACH ROW EXECUTE FUNCTION product_document_mutation_boundary();
