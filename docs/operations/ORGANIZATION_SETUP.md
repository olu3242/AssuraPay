# Organization Setup and platform administration

The authenticated `/setup` area groups company information, users and access, security, integration references, product configuration, and setup audit. Quick Find searches those destinations. The active workspace is always visible. Organization settings use the existing versioned ConfigurationService and its validation, simulation, review, independent approval, publication and monitoring transitions.

Company configuration supports the existing business name, industry, departments and NGN defaults, plus optional legal name, registration reference, contact details, address, country, time zone, locale and fiscal-year start. Existing configurations remain valid. Empty optional fields are omitted. Saved drafts and published versions remain distinct; a draft does not silently become effective company policy. The author cannot approve their own configuration.

Users and access reads actual memberships in the active workspace and summarizes canonical effective permissions and role sources. Role assignment reuses the existing catalogue, membership checks and segregation rules. Organization administrators see only their active workspace's members and setup audit. Personal account settings remain separate.

## Platform administrator boundary

`PLATFORM_ADMIN` is a separate operator assignment on an existing verified canonical identity, stored as `platformAdministration` in its identity document. It is not a workspace role, financial approval, tenant membership or database role. There is no HTTP endpoint to grant it and no email allowlist or user-editable metadata claim. Ordinary registration constructs identity fields explicitly and cannot accept this assignment.

Every platform setup request rechecks the active identity, verified Supabase binding, live unexpired session tied to that binding, and active unexpired assignment. Revoked or suspended identities, revoked methods, expired sessions and revoked assignments are refused. Organization operations continue to require their own active membership and permission keys even for a platform administrator. The platform credential view does not enumerate other organizations or expose their business records.

The owner-authorized operator command is `scripts/provision-platform-admin.ts`. It defaults to review only. It requires the existing identity identifier, exact verified provider-subject digest and an authorization reference. Applying additionally requires the reviewed identity-document SHA256. The command verifies the approved Supabase project, verified TLS and runtime schema readiness, then takes the canonical identity provisioning lock inside a transaction and calls PlatformAdministrationService. Assignment and `PlatformAdministratorGranted` audit are atomic. Repeated execution is idempotent. Existing identity fields, credentials, memberships and business permissions are preserved.

Run the command through the approved local or Preview environment store. Do not copy database connections or signing keys into command arguments, source control, issue descriptions or chat. Review and apply must use the same source and identity snapshot. A stale snapshot is refused. The application stores no new password and creates no duplicate identity.

## Credentials and deployment setup

Platform administrators see a status-only inventory grouped into identity/application, database/TLS, sandbox payments and transactional email/invitations. Each entry names its canonical environment reference, purpose, classification, requirement and configured/missing/invalid status. The server returns a fixed allowlist of metadata; it never returns environment values, raw provider errors, passwords, database connections, private keys or signing secrets.

Secret values stay in the existing deployment secret store. The platform screen links to Vercel project environment settings rather than accepting plaintext secrets into organization configuration. Organization integration versions retain credential references only. A configured key means configuration presence/format, not provider connectivity, sender verification, delivery or financial certification. Missing optional Paystack and Resend configuration remains separate from core authentication readiness. Existing deferred provider credentials and SMS selection remain deferred.

Live payments remain disabled. Historical migrations and the hosted migration ledger are unchanged by this capability. Preview deployment, source/permission tests, real database persistence and authenticated user acceptance each retain their own evidence.
