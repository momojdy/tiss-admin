# Product import — Phase 2: General activation, access review and allowance administration

Implemented 2026-12-17 on main, using the existing Wantiss production-development Supabase project. This phase deliberately does not launch importing or commerce.

## Feature and access boundary

- Vendor Dashboard → Features → General uses the existing `activate_feature` / `deactivate_feature` self-service RPCs and business-feature membership RLS. Ordinary activation is not an importer grant and does not require an admin decision. Existing ownership/role and business restriction rules still apply.
- General has a dedicated physical-product workspace. It does not use the legacy listing wizard. Publishing and manually creating General physical products are later catalogue work.
- A verified business owner may submit a Taobao/1688 review request with platform choice, purpose, estimated monthly volume and rights acknowledgement. An owner or business admin can read their verified business's review and allowance. Applications are closed by default; an authorized admin may open intake without turning extraction on.
- Approval is separate from allowance and does not allocate free requests or enable extraction. Suspension/revocation of import access does not deactivate General. Deactivating General preserves approval/allowance, blocks new reservations and successful completion, and permits safe settlement of already-incurred cost. The reported capability also respects the active General gate.
- All applications and reservations have the fixed `general` destination. No existing feature catalogue, wallet, payment or checkout is modified.

## Admin

Ecosystem → General follows the existing admin service hub UI. Server permissions require active staff, exact grants, and view or manage level as applicable. Self-review and self-allowance operations are prohibited. Super admin still follows the server-side self-management prohibition. No staff grants were assigned in this phase.

| Tab | Exact permission | Manage |
| --- | --- | --- |
| Requests | importer.access.review | Approve / needs information / reject; suspend / restore / revoke import access |
| Allowances | importer.usage.adjust | Grant time-bounded trial, adjust absolute limits, revoke trial |
| Plans | importer.plans.manage | Create immutable draft plan versions; not purchasable |
| Budgets | importer.provider.manage | Application intake, operation cost ceiling, UTC day/month spend ceiling and founder reserve |

The UI also requires the existing ecosystem view right. All privileged actions require an audit reason; provider cost is represented as integer USD micros. Review and allowance changes notify the business owner using the business-scoped General destination. No actual provider requests or billing are made by these controls.

## Shared database migrations

- 20261217103003_wantiss_general_import_phase2_admin.sql
- 20261217103351_wantiss_general_import_phase2_status_gate.sql

Both are recorded on the shared Supabase instance and mirrored in both repositories; apply only once to any target database. The consumer repo is the canonical migration sequence. Nine importer tables remain in the private RLS schema, direct client access denied; public RPCs use fixed search paths and explicit authorization. The migration does not seed budgets, allowances or prices. At verification all 40 businesses and 40 memberships remained, with zero General activations, applications, grants, budgets and plans. The four extraction/application/platform flags are false and the per-operation cost limit is zero.

## Verification

- `supabase/operations/verify_general_import_phase2.sql`: owner-run, pre-rollout-only rollback scenario on the main database, passed. Includes self-service activation, verified owner review, staff permissions, review/notification routing, idempotent grants/plan changes, budget/founder reserve controls, deactivation/reactivation, reported capability, settlement, suspension and revocation.
- `supabase/operations/verify_product_import_phase1.sql`: Phase 1 regression updated to activate General in the rolled-back fixture; passed.
- `supabase/operations/verify_general_import_roles.sql`: real anon/authenticated role denials passed, no persistent records.
- `node --test tests/general-import-phase2.test.cjs` in each repo (Node 22.13+ for admin): three checks per repo passed in source snapshot. Admin verifies exact monetary/count conversions; remaining checks are source contracts, not rendered UI tests.
- Database advisor notices for private RLS without public policies and intentionally authenticated security-definer RPCs were reviewed; access denial and guard tests passed. Other existing project-wide advisor findings are outside this phase.
- Full application lint/typecheck could not execute in this environment because dependencies and linters/TypeScript are not installed. Native authenticated journeys and visual acceptance on Expo Go have not been run. GitHub CI should be checked for the main commits. No deployment has been performed.

## Stop boundary

Phase 3 (actual provider connector, product-link jobs, extraction and normalization) is not started. Later work covers secure media storage, merchant-editable drafts, subscription checkout/verified entitlements, and General catalogue publication. Do not turn on extraction or buy an Apify plan before the later phases are authorized and verified. Phase 1's historical contract is superseded by this separate General activation prerequisite.
