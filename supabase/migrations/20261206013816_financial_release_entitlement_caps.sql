-- Additive financial controls. Existing history is inspected and never rewritten.
-- Serialize claims on the contractual entitlement even when reservations differ.
ALTER TABLE payment_instructions ADD COLUMN provider_reference_scheme TEXT NOT NULL DEFAULT 'legacy-v0'
  CHECK (provider_reference_scheme IN ('legacy-v0','workspace-v1'));
CREATE OR REPLACE FUNCTION enforce_release_entitlement_caps() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  entitlement_limit BIGINT;
  claimed NUMERIC;
  instructed NUMERIC;
  milestone_limit BIGINT;
  milestone_currency TEXT;
  invoice_limit BIGINT;
BEGIN
  IF NEW.status = 'CANCELLED' THEN
    IF EXISTS (SELECT 1 FROM payment_instructions p WHERE p.tenant_id=NEW.tenant_id
      AND p.workspace_id=NEW.workspace_id AND p.release_request_id=NEW.id
      AND p.status NOT IN ('FAILED','REVERSED')) THEN
      RAISE EXCEPTION 'RELEASE_HAS_ACTIVE_PAYMENT_INSTRUCTIONS';
    END IF;
    RETURN NULL;
  END IF;
  SELECT budget_amount_minor,currency INTO milestone_limit,milestone_currency FROM blueprint_milestones
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND id=NEW.milestone_id
    FOR NO KEY UPDATE;
  IF milestone_limit IS NULL OR milestone_currency<>NEW.currency THEN RAISE EXCEPTION 'RELEASE_MILESTONE_BUDGET_INVALID'; END IF;
  SELECT coalesce(sum(requested_amount_minor),0) INTO claimed FROM release_requests
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND milestone_id=NEW.milestone_id AND status<>'CANCELLED';
  IF claimed>milestone_limit THEN RAISE EXCEPTION 'RELEASES_EXCEED_MILESTONE_BUDGET'; END IF;
  SELECT net_payable_amount_minor INTO entitlement_limit FROM financial_entitlements
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND id=NEW.financial_entitlement_id
    FOR NO KEY UPDATE;
  IF entitlement_limit IS NULL THEN RAISE EXCEPTION 'RELEASE_ENTITLEMENT_NOT_VISIBLE'; END IF;
  SELECT coalesce(sum(requested_amount_minor),0) INTO claimed FROM release_requests
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id
      AND financial_entitlement_id=NEW.financial_entitlement_id AND status <> 'CANCELLED';
  IF claimed > entitlement_limit THEN RAISE EXCEPTION 'RELEASES_EXCEED_ENTITLEMENT'; END IF;
  SELECT amount_minor INTO invoice_limit FROM invoices
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND id=NEW.invoice_id FOR NO KEY UPDATE;
  IF invoice_limit IS NULL THEN RAISE EXCEPTION 'RELEASE_INVOICE_NOT_VISIBLE'; END IF;
  SELECT coalesce(sum(requested_amount_minor),0) INTO claimed FROM release_requests
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND invoice_id=NEW.invoice_id AND status<>'CANCELLED';
  IF claimed>invoice_limit THEN RAISE EXCEPTION 'RELEASES_EXCEED_INVOICE'; END IF;
  SELECT coalesce(sum(amount_minor),0) INTO instructed FROM payment_instructions
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND release_request_id=NEW.id
      AND status NOT IN ('FAILED','REVERSED');
  IF instructed > NEW.requested_amount_minor THEN RAISE EXCEPTION 'PAYMENT_RELEASE_AMOUNT_EXCEEDED'; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION enforce_milestone_existing_claims() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE claimed NUMERIC;
BEGIN
  SELECT coalesce(sum(requested_amount_minor),0) INTO claimed FROM release_requests
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND milestone_id=NEW.id AND status<>'CANCELLED';
  IF claimed>NEW.budget_amount_minor THEN RAISE EXCEPTION 'RELEASES_EXCEED_MILESTONE_BUDGET'; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION enforce_payment_release_cap() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  release_limit BIGINT;
  release_status TEXT;
  instructed NUMERIC;
BEGIN
  IF TG_OP='UPDATE' AND NEW.provider_reference_scheme IS DISTINCT FROM OLD.provider_reference_scheme THEN
    RAISE EXCEPTION 'PAYMENT_REFERENCE_SCHEME_IMMUTABLE';
  END IF;
  IF NEW.status IN ('FAILED','REVERSED') THEN RETURN NULL; END IF;
  SELECT requested_amount_minor,status INTO release_limit,release_status FROM release_requests
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND id=NEW.release_request_id
    FOR NO KEY UPDATE;
  IF release_limit IS NULL OR release_status='CANCELLED' THEN RAISE EXCEPTION 'PAYMENT_RELEASE_NOT_READY'; END IF;
  SELECT coalesce(sum(amount_minor),0) INTO instructed FROM payment_instructions
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND release_request_id=NEW.release_request_id
      AND status NOT IN ('FAILED','REVERSED');
  IF instructed > release_limit THEN RAISE EXCEPTION 'PAYMENT_RELEASE_AMOUNT_EXCEEDED'; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION enforce_entitlement_existing_claims() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE claimed NUMERIC;
BEGIN
  SELECT coalesce(sum(requested_amount_minor),0) INTO claimed FROM release_requests
    WHERE tenant_id=NEW.tenant_id AND workspace_id=NEW.workspace_id AND financial_entitlement_id=NEW.id
      AND status <> 'CANCELLED';
  IF claimed > NEW.net_payable_amount_minor THEN RAISE EXCEPTION 'RELEASES_EXCEED_ENTITLEMENT'; END IF;
  RETURN NULL;
END $$;

-- Refuse installation over an inconsistent history; recovery requires an audited lifecycle.
-- These SELECT policies exist only within this migration transaction. They let the
-- authorized non-BYPASSRLS migration owner inspect all tenants while RLS stays forced.
CREATE POLICY financial_caps_migration_read ON financial_entitlements FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY financial_caps_migration_read ON invoices FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY financial_caps_migration_read ON blueprint_milestones FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY financial_caps_migration_read ON release_requests FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY financial_caps_migration_read ON payment_instructions FOR SELECT TO CURRENT_USER USING (true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM financial_entitlements e JOIN release_requests r
      ON r.tenant_id=e.tenant_id AND r.workspace_id=e.workspace_id AND r.financial_entitlement_id=e.id
      AND r.status<>'CANCELLED' GROUP BY e.tenant_id,e.workspace_id,e.id,e.net_payable_amount_minor
      HAVING sum(r.requested_amount_minor)>e.net_payable_amount_minor)
    OR EXISTS (SELECT 1 FROM invoices i JOIN release_requests r
      ON r.tenant_id=i.tenant_id AND r.workspace_id=i.workspace_id AND r.invoice_id=i.id AND r.status<>'CANCELLED'
      GROUP BY i.tenant_id,i.workspace_id,i.id,i.amount_minor HAVING sum(r.requested_amount_minor)>i.amount_minor)
    OR EXISTS (SELECT 1 FROM blueprint_milestones m JOIN release_requests r
      ON r.tenant_id=m.tenant_id AND r.workspace_id=m.workspace_id AND r.milestone_id=m.id AND r.status<>'CANCELLED'
      GROUP BY m.tenant_id,m.workspace_id,m.id,m.budget_amount_minor HAVING sum(r.requested_amount_minor)>m.budget_amount_minor)
    OR EXISTS (SELECT 1 FROM release_requests r JOIN payment_instructions p
      ON p.tenant_id=r.tenant_id AND p.workspace_id=r.workspace_id AND p.release_request_id=r.id
      AND p.status NOT IN ('FAILED','REVERSED') GROUP BY r.tenant_id,r.workspace_id,r.id,r.status,r.requested_amount_minor
      HAVING r.status='CANCELLED' OR sum(p.amount_minor)>r.requested_amount_minor)
  THEN RAISE EXCEPTION 'FINANCIAL_CLAIM_HISTORY_REQUIRES_REVIEW'; END IF;
END $$;
DROP POLICY financial_caps_migration_read ON financial_entitlements;
DROP POLICY financial_caps_migration_read ON invoices;
DROP POLICY financial_caps_migration_read ON blueprint_milestones;
DROP POLICY financial_caps_migration_read ON release_requests;
DROP POLICY financial_caps_migration_read ON payment_instructions;

CREATE TRIGGER release_requests_entitlement_cap AFTER INSERT OR UPDATE ON release_requests
  FOR EACH ROW EXECUTE FUNCTION enforce_release_entitlement_caps();
CREATE TRIGGER payment_instructions_release_cap AFTER INSERT OR UPDATE ON payment_instructions
  FOR EACH ROW EXECUTE FUNCTION enforce_payment_release_cap();
CREATE TRIGGER financial_entitlements_claim_cap AFTER UPDATE ON financial_entitlements
  FOR EACH ROW EXECUTE FUNCTION enforce_entitlement_existing_claims();
CREATE TRIGGER blueprint_milestones_claim_cap AFTER UPDATE ON blueprint_milestones
  FOR EACH ROW EXECUTE FUNCTION enforce_milestone_existing_claims();
CREATE INDEX release_requests_live_entitlement_cap ON release_requests(tenant_id,workspace_id,financial_entitlement_id) WHERE status<>'CANCELLED';
CREATE INDEX release_requests_live_milestone_cap ON release_requests(tenant_id,workspace_id,milestone_id) WHERE status<>'CANCELLED';
CREATE INDEX release_requests_live_invoice_cap ON release_requests(tenant_id,workspace_id,invoice_id) WHERE status<>'CANCELLED';
CREATE INDEX payment_instructions_live_release_cap ON payment_instructions(tenant_id,workspace_id,release_request_id) WHERE status NOT IN ('FAILED','REVERSED');
