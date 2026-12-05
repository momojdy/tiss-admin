# Phase 5.1–5.17 foundation audit — 2026-12-05

## Result and scope

All 17 work packages are present and verified at the documented **foundation / gated Goodies scope**. This is 17/17 (100%) package coverage, not production acceptance for all features. Four defects were reproduced and corrected: unbound listing identity, validity extending beyond a known store-hours boundary, disagreement over Unicode title length, and listing lifetime exceeding nested authority expiry. The already-applied feed-completion migration was also missing from both repository histories at the start of this audit; its exact SQL is now mirrored without reapplying it.

Read the master plan and numbered Phase 5 requirements against the actual consumer, Tiss Admin, vendor paths and primary Supabase `ycbirmgppwavorwudlrv`. Initial main baselines were consumer `3262e6e` and admin `417d26a`. Concurrent Goodies 6.1 work through consumer `56cbf33` / admin `37c0ecd` was merged and preserved, then the affected checks were repeated against the combined source. No new visual design, business policy, supported market, dependency or helper copy was introduced by this audit.

## Corrections and evidence

| Finding | Before | Correction and regression |
|---|---|---|
| Source identity | Decoder accepted any nonempty entry ID; original SQL emitted a spaced JSON tuple, unlike the canonical compact source key. Reproduced using the primary source page. | Require exact `listingRefKey(ref)` identity in both shared decoders; emit compact SQL tuple. Bound the entry-ID envelope separately at 2048 characters so a valid escaped 256-character opaque source ID survives. Actual merged primary page passes the strict Goodies decoder; tampered IDs for both entries fail. |
| Known schedule deadline | A five-second listing TTL crossed a store closing three seconds away. New regression failed before the correction. | Private `goodies_schedule_deadline` caps validity by real opening/closing, overnight/day, minute-grid/timezone transitions and earlier authority expiry. Tests cover second precision, overnight, timezone, invalid zone, DST, grid and earlier expiry. Existing availability/admission policy is unchanged. |
| Unicode limits | JavaScript UTF-16 length rejected a 512-code-point title that PostgreSQL accepts. | Display text uses Unicode code-point length; 512/513 boundary tests agree with PostgreSQL. |
| Nested validity | Listing lifetime could exceed projected media, price, conversion or deadline expiry. | Fail closed unless listing validity is no later than every supplied authority deadline; regression exercises each boundary. |
| Migration history | Deployed completion SQL existed as a candidate but the actual migration file was absent at initial main heads. | Restore `20261205083655_wantiss_discovery_feed_completion.sql` byte-for-byte. It was already installed; no duplicate application. |

Applied correction: `20261205085438_wantiss_discovery_contract_and_validity_audit.sql` on the existing primary project. It adds a private schedule helper and replaces the projection function; no client grants, owning-domain data changes or release approvals. The subsequent, independently implemented `20261205090509_wantiss_goodies_discovery_integration.sql` preserves the canonical ID and helper call while adding its own source metadata/media integration. No second compatibility patch was required. All 64 deployed discovery-related function bodies match the final migrations, and discovery migration files match between repositories.

Core fix commits: consumer [260db55](https://github.com/momojdy/tiss_tiss_beta/commit/260db5519864edc8da1b3c3200675b26381f3c2f), admin [1a3a98a](https://github.com/momojdy/tiss-admin/commit/1a3a98a). Main integration commits: consumer `903bc2e` (after `e8980fc`), admin `890c4d1` (after `58294b5`). No historical applied migration was edited.

## Full work-package checklist

Each checked row means verified within its stated scope; it does not admit another source adapter or certify production operation.

| Package | Status and actual evidence |
|---|---|
| 5.1 Universal listing contract | [x] Mirrored typed projection and strict parser, source tuple/target binding, bounded metadata, media proportions/access/expiry, money units and validity. Eleven contract tests, including the new identity and expiry/Unicode regressions. |
| 5.2 Existing listing-table audit | [x] Existing 20-family admission register reviewed against actual source/authority paths. Four candidate families identified; this does not activate Stayz, Frenzies or Konsoliss. Goodies remains the sole implemented adapter family. Generic prototype publication is not treated as source authority. |
| 5.3 Shared discovery index | [x] Private reference/index/work/scope design retains owning-feature authority. No copied checkout, inventory, auction or booking authority. Source identities and market mappings are explicit. |
| 5.4 Publication synchronization | [x] Actual source triggers, queued work and bounded claim/projection verified. Primary rollback test projects the existing product and merchant only inside its transaction. |
| 5.5 Update synchronization | [x] Revision invalidation, scope propagation and compare-and-swap finalization tested, including independent sessions. Stale or duplicate claims cannot finalize. |
| 5.6 Delisting / deletion | [x] Direct removal, merchant barrier, missing-source classification, negative acknowledgement and interleavings tested in isolated SQL; live verifier reads real authority without deleting source rows. |
| 5.7 Merchant eligibility | [x] Existing Goodies admission, memberships, restriction and timed-boundary rules retained. No new verified-only publication policy or payout rule. |
| 5.8 Regional eligibility | [x] Canonical source country and listed market UUID enforced before projection/read. Manual customer preference enforced; unsupported/forged context rejected. Existing five-market catalogue unchanged. |
| 5.9 Availability | [x] Real moderation, availability, positive stock, store-hours/timezone and scheduled-slot authority rechecked. Known time boundaries now cap validity. No inventory reservation implied. |
| 5.10 Pricing / currency | [x] Actual Goodies USD minor units; no merchant price, fabricated discount, automatic FX or invented currency. Optional conversion provenance/expiry remains explicit and gated. |
| 5.11 Feature release | [x] Current immutable policy revision, market/capability/lifecycle/operational/time gate enforced. All 300 feature × market × capability combinations deny in the committed primary state. |
| 5.12 Secure feed | [x] Narrow authenticated context/feed gateways bind real database session, buyer entitlement, account restriction, selected market and current source/release truth. Primary authenticated SQL-role positive/negative checks pass. |
| 5.13 Pagination / cursors | [x] Bounded keyset pages, generation, terminal state, TTL and account/session ownership tested. Forged, over-limit, cross-account and same-account other-session requests reject. |
| 5.14 Duplicate prevention | [x] Atomic candidate/mapping identity, single-use claim and cross-page uniqueness tested. Consumer now rejects source/entry aliases rather than deduplicating arbitrary IDs. |
| 5.15 Indexes / query optimization | [x] Seven targeted completion indexes and representative keyset EXPLAIN checked in the SQL fixture. This is not a scaled production-load benchmark. |
| 5.16 Reconciliation | [x] Bounded missing/stale-source repair, removal, live-lease preservation, cursor prune and health routines verified. Production scheduler/worker operation is not enabled by installing routines. |
| 5.17 RLS / permissions / API | [x] All 12 current private tables have RLS; anon/authenticated/service-role direct schema/function/table/column grants denied. Narrow context/feed gateways allow authenticated callers only. Actual HTTP private-schema and anonymous RPC denials checked. |

## Consumer, admin, vendor and backend integration

| Workspace | Verified connection / change |
|---|---|
| Consumer `tiss_tiss_beta` | Corrected shared channel/listing decoder used by the preserved gated Goodies transport. The actual current SQL page passes `decodeGoodiesPage`, not only a synthetic contract fixture. Existing cards, route validation, startup hydration and market/auth logic retained. No audit UI change. |
| Tiss Admin `tiss-admin` | Same contract corrections/tests and exact SQL mirrored; permission-checked Goodies status from the concurrent 6.1 work retained. Editor/market recovery tests pass. No browser-side worker or direct private-table access introduced. |
| Vendor dashboard | Existing Goodies product save/availability, moderation and store/activation authority remains the publication source. The installed source hooks invalidate discovery after those operations; 22 vendor regressions pass. Generic wizard placeholders are still not admitted as transactional authority. |
| Supabase primary | Current source/session/release checks, private projection and queue/cursor ACL verified together. Nine original source-capture triggers retained. No live source, order, inventory, payment or market mutation; all verification fixtures roll back. |
| CMS | No new audit screen or copy. Existing consumer/admin shared content and editor recovery remain covered. The concurrent Goodies work's three shared CMS fields and existing preview/editor paths were preserved. |

## Observed verification

| Check | Observed result |
|---|---|
| PostgreSQL 17.6 isolated fixture / independent-session pipeline | **183 PASS groups**, zero failures: original 165 + six audit groups + 12 preserved 6.1 compatibility groups. Actual PostgreSQL execution, not an abstract model. Identical fixtures/migrations wired into both CI workflows. |
| Primary rollback verifier | **34/34 checks**, rerun after merging 6.1. Reproducible `supabase/operations/verify_phase5_foundation_audit.sql`; aborts if its known gated baseline has changed. Uses actual SQL authenticated role and transaction-local synthetic sessions, not an issued customer JWT. |
| Existing primary 5.4–5.11 verifiers | Eight verifier groups passed after the correction; no owning-source DML. |
| Primary payload → actual current consumer decoder | Two real source projections accepted, canonical identity checked; each tampered identity rejected. All policy/projection/session fixtures rolled back. Raw source payloads are not committed. |
| Actual primary HTTP denial | Private discovery schema HTTP 406 / `PGRST106`; anonymous context and feed RPCs each HTTP 401 / `42501`. Public publishable key only; no service key. |
| Consumer combined Home/market/auth/host regressions | 166 passed; includes 11 listing-contract and six Goodies transport cases. Separate actual startup-hydration suite: four passed. |
| Admin combined Home/market/editor/recovery regressions | 137 passed. Separate current Goodies transport six, admin recovery 30 and navigation four passed. |
| Vendor / admin broader boundary regressions | Vendor 22 passed; admin Goodies 72 passed / two existing skips, admin auth 17 passed. Counts are suite counts, not a summed unique total. |
| Design model | 13 model checks passed; separate from SQL evidence. |
| TypeScript / lint | Both full TypeScript checks passed. Consumer configured lint and changed-contract ESLint passed with zero changed-contract warnings/errors. |
| Current combined source bundle exports | Consumer web and admin Android + iOS exports passed. These are local bundles, not installed-device acceptance or deployment. |
| Repository / deployed SQL parity | All discovery migrations mirrored; all 64 current deployed function bodies match final SQL. |

`docs/homepage/phase5_audit_contract_validity_test.sql` contains source fixtures and belongs only in the isolated CI database, never the primary project. The primary operation is a separate explicitly rolled-back verifier. Local PostgreSQL fixtures used no second Supabase project or branch. Work stayed on both main branches; no app, Edge function, hosting or store deployment.

## State coverage and current release boundary

| State / risk | Evidence and limit |
|---|---|
| Eligible / unavailable / gated | Actual-source positive rollback page; committed policy-off state returns UNAVAILABLE rather than fabricated empty success. |
| Invalid / stale / expired | Context, cursor, source revision, stock, restriction, schedule and nested validity boundary tests fail closed. |
| Unauthorized / wrong account or session | Primary SQL-role denial and HTTP anonymous denial; private data access denied for all three client roles. |
| Races / lifecycle | Independent-session trigger, CAS, withdrawal and release-pointer tests pass. |
| UI loading / empty / error / recovery | Existing Home transport/host, market/editor recovery and startup-cancellation tests pass. No new device gesture/visual acceptance claimed. |
| Production scale / worker operation | Representative index plans and bounded routines verified. Sustained throughput budgets, representative load, scheduled worker/reconciliation/pruning, alerting and operational acceptance remain open. Database statement timeout and cursor bounds are not proof of a complete production rate-limiter. |

Final observed primary state: adapters enabled **0**, candidates **0**, release policies/current approvals **0**, cursors **0**, measured media **0**, expired leases **0**; the same two dirty refs and one dirty scope remain for an authorized worker. Synthetic audit users/sessions **0** after rollback. No provider became externally available.

The final security advisor completed and still reports existing wider-project warnings: nine anonymous definer entry points, 306 authenticated definer entry points, disabled leaked-password protection and `pg_net` in public. Definer advisories require per-operation authorization review; their counts alone do not establish exploits. They were not bulk-revoked during this discovery audit because that would affect unrelated app APIs. Guidance: [anonymous RPC grants](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [authenticated RPC grants](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), [extension schema](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public). Existing broader Expo Doctor failure recorded in the prior Goodies CI remains outside this passing scoped audit; these local exports do not clear it.

**Stopping point:** Phase 5 foundation fixes and regression coverage complete. Preserved Phase 6.1 remains open for controlled positive signed-in HTTP/client, measured-media, worker/operations, build/pilot and founder-approved release acceptance described in its report. Other 19 feature adapters remain excluded. Do not enable discovery, advance to 6.2 or declare 3.2 ready from this audit. No unresolved commercial/design decision was invented.
