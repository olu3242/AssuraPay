# AssuraPay staging: verified email and durable onboarding

Use a dedicated PostgreSQL database and a restricted application login, separate from every other project. Apply all repository migrations through the governed migration ledger. Set TLS to `verify-full`; never deploy an owner password. The runtime verifies schema checksums and does not migrate on request.

Preview branch environment (server-only):
- `ASSURAPAY_DEPLOYMENT=staging`, `ASSURAPAY_PERSISTENCE_ADAPTER=postgres`, `ASSURAPAY_DATABASE_SSL=verify-full`
- `ASSURAPAY_DATABASE_URL`: staging-only restricted role connection, stored as a sensitive Vercel Preview variable.
- `IDENTITY_ASSERTION_KEYS`, `IDENTITY_ASSERTION_ACTIVE_KEY_ID`, `IDENTITY_ASSERTION_ISSUER`, `IDENTITY_ASSERTION_AUDIENCE`: unique staging assertion keyring.
- `ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL=NEON_AUTH`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_ORIGIN`: dedicated managed auth URL and exact trusted Preview origin.

The managed provider sends a sign-in OTP to the supplied inbox. Registration and returning sign-in request the same code without disclosing account existence. No identity or session is minted until the provider confirms the code and the matching verified email. The server binds the provider's stable project-qualified subject to the local identity, and never links an already existing identity merely by email address. Workspace membership and permissions remain independent. Provider tokens are neither returned to the browser nor persisted by AssuraPay. Legacy direct-return verification is reserved for isolated local synthetic certification and refused on Vercel, staging, or production.

The buyer and seller views are preferences, not authorization. Verify both separately via protected Preview: new account, delivered code, rejected invalid/reused code, workspace creation, role view switching, sign-out and reauthentication, unauthorized cross-workspace access denial. Confirm mobile and desktop usability. Real inbox delivery requires controlled test recipients. Shared managed sender is for staging; production needs a dedicated sender, abuse and rate-limit review, and separate approval.
