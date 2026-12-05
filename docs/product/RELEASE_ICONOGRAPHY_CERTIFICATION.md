# Release evidence and iconography — December 5, 2026

Baseline: PR [#62](https://github.com/olu3242/AssuraPay/pull/62), `5bd647999b9382458ee1a4e69376e210ae9798b2`. The registered capability is `delivery.release-iconography`. This batch changes presentation and release evidence; it does not grant authority or activate payment providers.

## Release checks

| Check | Evidence / result | Remaining requirement |
| --- | --- | --- |
| RC01 CI diagnosis | Run `47449849079`, postgres job `145448549154`, step 13 fails before browser test collection with `E2E_AUTH_CONFIGURATION_REQUIRED: ASSURAPAY_E2E_SUPABASE_URL` at `playwright.config.ts:78:11`. Expected negative PostgreSQL probes are not the failing gate. | Configure all three E2E identity/email variables in GitHub; rerun on the actual candidate. |
| RC02 exact revision proof | CI checks out the PR head and uploads the full report plus provenance. `certify:release-evidence` rejects a stale head, skipped/missing/duplicate/failed gates and changed source. | A report is authoritative only for its recorded full SHA. The baseline committed report names `eb4775c56893072d860ef1c39f28f24290c6c643`, not the baseline PR head. |
| RC03 hosted identity | Both connected Supabase accounts deny access to `xzxiskrklmwwglobhgay`; CLI project inventory does not contain it. | Restore owning account access. Only this approved project may be used. No hosted migration is authorized in this batch. |
| RC04 payment sandbox | Existing adapters and automated tests remain separate from provider confirmation. | Vercel Preview lacks `PAYSTACK_SECRET_KEY`. Real signed callbacks, transfers, reversals, duplicate delivery and outages require the test account. |
| RC05 email | Vercel contains notification configuration, but no `RESEND_API_KEY` or `EMAIL_FROM`. | Supply a verified sender and approved test recipient; certify real receipt and event verification. No email has been sent by this batch. |
| RC06 persona journeys | Shared presentation retains the existing membership and permission checks for all eight personas. | Real authenticated browser journeys require approved Supabase, Mailpit and the durable test environment. |
| RC07 conversion | Local/public UI evidence is scoped separately from a hosted durable lead, notification and attribution journey. | Hosted lead persistence and authorized reporting need canonical backend configuration and approved recipient. |
| RC08 release decision | Local source, hosted staging, controlled pilot and production are separate decisions. | Main merge, hosted migrations, live payments and production deployment remain outside this batch. |

## Environment reconciliation

Vercel project `assura-pay-web` in `eduradiusllc` contains 25 variables shared by Preview and Production. This is not an empty configuration. It includes `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`, database and assertion settings. The Next.js backend reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; those canonical names are absent. The encrypted legacy URL was not verified as the approved target. No value was copied to a different name or environment, and no secret is included in this report.

GitHub repository secrets are empty. The durable browser gate requires `ASSURAPAY_E2E_SUPABASE_URL`, `ASSURAPAY_E2E_SUPABASE_PUBLISHABLE_KEY` and `ASSURAPAY_E2E_MAILPIT_URL`. Local presence checks found only `SUPABASE_URL` in the app override file. Configure secrets in the relevant secret stores, never in source or browser bundles. [Vercel environment settings](https://vercel.com/eduradiusllc/assura-pay-web/settings/environment-variables), [GitHub Actions secrets](https://github.com/olu3242/AssuraPay/settings/secrets/actions).

## Icon system

`business-icon.tsx` owns named, tree-shaken imports from the existing Lucide dependency. The registry exposes generic SVG glyphs; private semantic mappings live in `lib/iconography.ts`. Legacy template components use compatibility exports from this same renderer. No second icon library or raster icon asset is introduced.

| Persona | Glyph | Label remains visible |
| --- | --- | --- |
| Buyer | ShoppingBag | Buyer |
| Seller | Store | Seller |
| Enterprise | Building2 | Enterprise |
| Finance | Landmark | Finance |
| Verifier | ClipboardCheck | Verifier |
| Disputes | Scale | Disputes |
| Compliance | ShieldCheck | Compliance |
| Admin | Settings | Admin |

Public outcome cards, benefits, journey, trust, industries, FAQ, mobile menu, theme and conversion actions use business meanings. Private product navigation, persona switcher, record tabs, related records, lifecycle forms, lookup, configuration, notifications and advisory assistance use the same registry. Functional carousel controls retain accessible names and use chevrons, play and pause glyphs.

Sizes are 16, 20, 24, 32 and 48 pixels with a 1.8 stroke. Decorative SVGs are hidden from assistive technology; informative SVGs have names. Status labels remain visible and use a shared palette independent of persona. `SUBMITTED`, `APPROVED` and `RECONCILED` cannot display “Settlement confirmed”; only the actual `SETTLED` state can. Only actual processing receives a repeating indicator. Financial approval glyphs remain static. Entrance and hover motion is brief; reduced-motion disables it. No unread count, financial result or agent result is invented.

## Verification and evidence boundaries

Focused icon, application chrome and provenance tests validate semantics, accessibility, mapping completeness and fail-closed release claims. Full certification, production-build rendering, responsive controls, keyboard behavior, reduced motion and Preview observations must each be reported with their actual result. Evidence generation must never edit a report's recorded SHA to match a later commit.

Generated REOS metadata and append-only execution records can be committed after a source candidate. That later evidence commit requires its own CI artifact for an exact-head release claim. Neither local public rendering nor a ready Preview substitutes for credential-backed identity, provider approval, reconciliation, institutional custody arrangements or explicit production authorization.

## Local verification result

On December 5 the candidate working tree passed all eleven repository gates: 1,257 unit tests across 145 files, 39 integration-selected tests, 22 end-to-end-selected tests, lint, types, five structural validators and the production build. The integration/end-to-end scripts select subsets of the same 1,257-test collection; their counts are not additional distinct tests. The generated pre-commit report honestly records baseline HEAD `5bd647999b9382458ee1a4e69376e210ae9798b2` plus changed source. It is not an exact-head certificate for a later commit. The CI provenance artifact is the required exact-head authority.

Five public Chrome scenarios passed against the final production build served with an explicitly development/memory backend: master brand, carousel keyboard and theme, compact mobile menu, six viewports, consented enquiry acceptance and analytics opt-in. The local acquisition receipt is a real response from that disposable memory composition, not hosted persistence or email delivery. Eight loaded scripts and the HTML passed the internal-marker audit; zero public source maps and zero browser errors were observed. All visible header controls fit at 320, 390, 768, 1024, 1440 and 1920 pixels. The audit also exercised reduced motion and compact-menu keyboard behavior.

[Local audit](../evidence/release-iconography/local-audit.json), [desktop capture](../evidence/release-iconography/local-desktop.png), [mobile capture](../evidence/release-iconography/local-mobile.png). The audit records its baseline SHA and changed-source list rather than claiming a clean committed revision.

The user explicitly limited the remaining work to local and public Preview checks. RC03–RC06 and hosted RC07 are deferred. Local source/public UI may proceed to Preview; hosted staging, controlled pilot and production remain NO-GO until their separate credentials, approvals, institutional arrangements and operational gates pass.
