# Certified landing-review integration

The public application root now shares the reviewed layout and copy hierarchy
with workflow-review, using the application's existing global theme tokens and
Inter font. The five stakeholder roles are accessible tabs with explicit role-specific
content, keyboard navigation and footer deep links. Buyer/seller setup keeps
the existing authenticated onboarding routes. Enterprise, finance and institution
enquiries carry explicit segment and intent parameters to the canonical contact
form, not to anonymous authenticated-workspace routes.

The sample order is the existing #AP-4092 commitment. The purchase-story
review action opens the same buyer review panel, with actual sample quantities,
packing-slip status and proof checks. It does not create a second acceptance or
authorization workflow. Independent release authorization and external settlement
remain separate sandbox steps; no actual funds move. The existing local video,
AI guidance, template and intake components remain available.

Trust information has aligned headings, restrained informational card styling
and reduced spacing into the pilot/demo section. The public page uses shared
semantic palette tokens. The seller accent is presentation-only, not authorization.

`playwright.certified-landing.config.ts` runs the public root against a loopback
development server with memory persistence, disabled relay, sandbox payment mode
and no configured real provider. The nine viewport tests cover five role lenses,
image decoding, overflow, trust alignment, keyboard controls, CTA routing and
the shared simulated lifecycle. The existing product demo and advisory tests
also remain in the suite. Hosted identity verification, private storage, live
AI budget and real-device testing are separate gates and are not claimed by
local results.

The deployed baseline is the protected AssuraPay staging commit
e0a1e211f2b8b00ec30a8322592264c58e7b26a2. Deployment must stay on a
reviewed, protected staging branch with its approved Supabase project and
sandbox-only controls; production or cross-application deployment is excluded.
