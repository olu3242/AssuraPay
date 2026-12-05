-- Extend canonical governed records; no duplicate invitation or identity tables.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM trust_records WHERE collection = 'identities'
    AND tenant_id IS NULL AND workspace_id IS NULL
    AND coalesce(status,'ACTIVE') <> 'DELETED' AND payload->>'email' IS NOT NULL
    GROUP BY lower(btrim(payload->>'email')) HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM trust_records WHERE collection = 'authenticationMethods'
      AND tenant_id IS NULL AND workspace_id IS NULL
      AND payload->>'provider' = 'supabase' AND payload->>'providerSubjectReference' IS NOT NULL
      GROUP BY payload->>'providerSubjectReference' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'IDENTITY_DUPLICATE_REVIEW_REQUIRED';
  END IF;
END $$;
-- Global identity uniqueness is confined to the canonical tenant-neutral plane.
CREATE UNIQUE INDEX identity_active_email_unique
  ON trust_records (lower(btrim(payload->>'email')))
  WHERE collection = 'identities' AND tenant_id IS NULL AND workspace_id IS NULL
    AND coalesce(status,'ACTIVE') <> 'DELETED';
CREATE UNIQUE INDEX identity_supabase_subject_unique
  ON trust_records ((payload->>'providerSubjectReference'))
  WHERE collection = 'authenticationMethods' AND tenant_id IS NULL AND workspace_id IS NULL
    AND payload->>'provider' = 'supabase';

CREATE UNIQUE INDEX counterparty_invitation_active_contact
  ON trust_records (workspace_id, (payload->>'contractId'), (payload->>'recipientHash'))
  WHERE collection = 'invitations' AND payload->>'purpose' = 'COUNTERPARTY'
    AND status IN ('PENDING', 'ACCEPTED');

CREATE UNIQUE INDEX counterparty_participant_binding
  ON trust_records (workspace_id, (payload->>'invitationId'), (payload->>'identityId'))
  WHERE collection = 'agreementParticipants';

CREATE INDEX counterparty_agreement_records
  ON trust_records (workspace_id, collection, (payload->>'contractId'))
  WHERE collection IN ('invitations', 'agreementParticipants', 'agreementAcceptances', 'invitationResponses');

CREATE POLICY counterparty_records_workspace ON trust_records AS RESTRICTIVE
  USING (
    NOT (collection IN ('invitationTokens', 'invitationClaims', 'invitationDocuments', 'invitationResponses',
      'invitationContactChallenges', 'invitationReminders', 'agreementParticipants', 'agreementAcceptances', 'referralAttributions')
      OR (collection = 'invitations' AND payload->>'purpose' = 'COUNTERPARTY'))
    OR (tenant_id = trust_current_tenant() AND workspace_id = trust_current_workspace())
  )
  WITH CHECK (
    NOT (collection IN ('invitationTokens', 'invitationClaims', 'invitationDocuments', 'invitationResponses',
      'invitationContactChallenges', 'invitationReminders', 'agreementParticipants', 'agreementAcceptances', 'referralAttributions')
      OR (collection = 'invitations' AND payload->>'purpose' = 'COUNTERPARTY'))
    OR (tenant_id = trust_current_tenant() AND workspace_id = trust_current_workspace())
  );

-- A recipient's inbox directory contains encrypted capabilities, no contact or agreement terms.
-- The restrictive policy also blocks the older, broad untenanted-record branches for this collection.
CREATE POLICY invitation_identity_links_actor ON trust_records
  USING (collection = 'invitationIdentityLinks' AND tenant_id IS NULL AND workspace_id IS NULL
    AND principal_id = trust_current_actor())
  WITH CHECK (collection = 'invitationIdentityLinks' AND tenant_id IS NULL AND workspace_id IS NULL
    AND principal_id = trust_current_actor());
CREATE POLICY invitation_identity_links_restrict ON trust_records AS RESTRICTIVE
  USING (collection <> 'invitationIdentityLinks' OR (tenant_id IS NULL AND workspace_id IS NULL
    AND principal_id = trust_current_actor()))
  WITH CHECK (collection <> 'invitationIdentityLinks' OR (tenant_id IS NULL AND workspace_id IS NULL
    AND principal_id = trust_current_actor()));

CREATE FUNCTION protect_counterparty_invitation_history() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF OLD.collection IN ('invitationTokens', 'invitationClaims', 'invitationDocuments',
    'invitationResponses', 'agreementParticipants', 'agreementAcceptances', 'referralAttributions',
    'invitationReminders', 'invitationIdentityLinks') THEN
    RAISE EXCEPTION 'PRODUCT_HISTORY_IS_APPEND_ONLY' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_counterparty_invitation_history() FROM PUBLIC;
CREATE TRIGGER counterparty_invitation_history_immutable BEFORE UPDATE OR DELETE ON trust_records
  FOR EACH ROW EXECUTE FUNCTION protect_counterparty_invitation_history();
