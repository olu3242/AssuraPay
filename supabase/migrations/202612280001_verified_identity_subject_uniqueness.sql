-- Prevent simultaneous managed sign-ins from creating duplicate identities or
-- binding one verified provider subject to multiple local identities.
CREATE UNIQUE INDEX IF NOT EXISTS trust_identity_live_email_uniq
  ON trust_records (lower(payload->>'email'))
  WHERE collection = 'identities' AND payload->>'status' <> 'DELETED';

CREATE UNIQUE INDEX IF NOT EXISTS trust_identity_managed_subject_uniq
  ON trust_records ((payload->>'provider'), (payload->>'providerSubjectReference'))
  WHERE collection = 'authenticationMethods' AND payload->>'provider' = 'neon-auth-email-otp';
