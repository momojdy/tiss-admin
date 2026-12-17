# Wantiss General product importer — Phase 3 (17 December 2026)

## Goal

A mobile-first Wantiss merchant can activate General normally, apply separately for import access, paste a Taobao/Tmall/1688 product link, import source facts into a private editable draft, replace text and photos, set independent Wantiss selling prices/discounts, and ultimately publish physical products through General. Paid allowances will fund centrally controlled provider costs. Never expose supplier cost, private snapshots, credentials or other merchants' records in the buyer catalogue. Preserve existing Wantiss UI, services, one wallet and one ledger. No billing, launch or paid provider action until the founder separately authorizes activation.

## Phase 3 implemented

- Migration `20261217104743_wantiss_product_import_phase3_jobs.sql` applied to the shared Wantiss database and mirrored in both repositories. Three new private RLS tables: jobs, attempts, immutable-by-API source snapshots. Existing Phase 1/2 reservations, entitlement, cost ledger, staff permissions and General activation are reused, not duplicated.
- Owner/admin merchant RPCs `wantiss_import_start_job`, `wantiss_import_list_jobs`, `wantiss_import_cancel_job`. The start contract accepts a canonical platform and numeric source ID, one job key per operation, with authoritative approval, entitlement, quota, concurrency, global UTC daily/month ceilings and founder reserve checked before any provider dispatch. Verified merchant scope and business isolation enforced, no direct table access. Job status deliberately omits raw product payload, cost and provider run reference.
- Strict pure link parser for canonical HTTPS Taobao/Tmall and 1688 desktop/mobile product links embedded in share text. Discards tracking, denies credentials, ports, unknown/ambiguous links, local addresses and lookalike hosts. It never fetches a pasted URL or follows redirects. Opaque short share codes return EXPAND_SHARE_LINK; trusted expansion is not yet implemented. Phase 5 will connect the paste input to this canonical contract.
- One job plus provider attempts, one active paid job per platform/source globally (other merchants receive retryable SOURCE_BUSY, no charge); 15-minute private cache creates independent business-scoped jobs without another provider call. A cache hit still consumes a merchant import/attempt allowance under existing Phase 1 accounting; no provider cost. Snapshot carries original provider fields, adapter contract version, real run and build ID, time and expiry. No fake descriptions, prices, stock or translations. No raw HTML or supplier account IDs in snapshot top-level allowlist. Phase 4 performs detailed normalization and media/rights controls.
- Worker source under `supabase/functions/wantiss-import-worker`, only reachable after a separate deployment/configuration. Exact actor IDs and one-product inputs, pinned build required before dispatch. Fixed HTTPS Apify API, no arbitrary URL network access, redirects disabled, bounded response bytes, timeouts, minimum data validation, provider actual cost from authenticated terminal run. No automatic retry of paid POST after uncertain result. Worker RPCs are service-role only; HTTP worker requires its independent secret. No schedule, secret or worker deployed by Phase 3.
- Fenced dispatch permission (once per attempt), run ID recorded before polling, lease and durable job, one bounded known-terminal fallback only for 1688 when first result fails and remaining reserved cap/attempt allowance permits. 12 polls max per attempt before quarantine; recovery of known run requires operator evidence and a trusted service role. Unknown charge retains reservation and source lock. Cost overrun books actual charge and turns off the importer. On cancellation, suspension, expiry or disabled feature, stop new provider work, best-effort abort existing run, retain and reconcile actual known charge without consuming a successful merchant import unit. Queued jobs expire after 15 minutes.
- Tiss Admin → Ecosystem → General → Jobs, using existing layout and provider-manager view permission. Paginated real records, status, cache hit, attempts, reservation cap, known final charge, cancellation and reconciliation notice. Read-only at this stage; no button dispatches or releases unconfirmed costs.

## Provider contracts and conservative safety ceilings

| Adapter | Exact Apify actor | Fixed per-run cap (USD) |
| --- | --- | ---: |
| taobao_v1 | sleepmodesystems/taobao-product-details-scraper (MUqGgf1kdc6vYvWE7) | 0.010 |
| 1688_primary_v1 | laptime/1688-product-details-scraper (GBxAaaifG8j9Kx7MB) | 0.010 |
| 1688_fallback_v1 | blueskyscraper/1688-product-details-scraper (vSKDel6pLyC1P9N83) | 0.015 |

The lifetime operation reservation is $0.010 for Taobao or $0.025 for 1688 including fallback. These are safety ceilings, not prices or guaranteed provider charges. Each run uses Apify maxTotalChargeUsd plus single-ID input, maxItems, 90-second provider timeout, no restart, and a verified build pin. Both phase 1 budget limits must be configured at rollout. Actual provider charges can differ; the overrun breaker records the discrepancy. No price selection or cap activation has been done.

## Verification

- 12 dependency-free Node fixture tests for canonical links, exact actor inputs, provider data contracts, no manufactured values, cost precision, refusal without claim/preflight, one bounded POST, lost-response quarantine, known-run polling, failure/abort/unknown-cost handling, response limits and fixed host. 1 admin source-contract test, passed. CI adds these plus Deno worker typecheck to existing workflows.
- `supabase/operations/verify_import_jobs.sql`: rollback-only on main database. Synthetic identities/businesses/allowances, idempotency, cross-tenant restrictions, single active source, cache independence, exact reserved/actual cost and combined fallback, dispatch and poll fencing, stale/ambiguous attempts, cancellation, deactivation, poll limit and spend-overrun kill switch passed. No provider HTTP.
- `supabase/operations/verify_import_job_roles.sql`: actual anon/authenticated/service_role ACLs passed. Prior Phase 2 rollback regression passed. Advisor warnings about private RLS with no policies and authorized definer RPCs are intentional; no new unindexed FK findings on importer tables. All 12 importer RLS tables are inaccessible directly to clients; worker RPCs service-role only.
- Read-back: zero jobs, attempts, snapshots, actual approvals, allowances, budgets; four feature/application flags false, operation cap zero. Existing 40 businesses and 14 cron jobs were unchanged. No additional Apify credits consumed. No provider secret set, no scheduled job added, no edge function deployed and no merchant billing or commerce. Fixture test data rolled back.
- Local Deno/Expo toolchains unavailable in this scratch workspace, so remote CI is the full TypeScript/bundle check; native Expo Go and live extraction/credentials remain unverified. Provider metadata was inspected read-only; fixture data is synthetic and does not prove live supplier availability. Real-product tests are a separately authorized rollout gate.

## Later rollout configuration (do not do now)

When approved: obtain least-privilege Apify token, verify current actor build versions and pricing/cap behavior, configure server-only APIFY_TOKEN, WANTISS_IMPORT_WORKER_SECRET (random 32+ characters), WANTISS_IMPORT_TAOBAO_BUILD, WANTISS_IMPORT_1688_PRIMARY_BUILD, WANTISS_IMPORT_1688_FALLBACK_BUILD (exact numeric build versions). Existing Supabase service role remains strictly server-only. Deploy worker then schedule bounded invocation with Vault-protected secret (existing pg_cron/pg_net available; do not enable now). Test one authorized product per supplier, then reconcile actual charge with Apify. For lost response, do not blindly dispatch or release reservation: check Apify actor/account, run timestamp and exact canonical input; trusted operator may call the service-only recover-run RPC with exact run/build reference, then existing worker polls it. Without evidence retain quarantine; documented operator runbook/monitoring required before live use. Durable snapshots are private and need a reviewed retention policy in Phase 4/8.

## Roadmap / remaining

1. Phase 1 — importer access, private quotas, subscription contract and spend foundation: implemented.
2. Phase 2 — General self-service feature, special import application/review, permissions, trial limits and admin controls: implemented.
3. Phase 3 — adapters, canonical source validation, durable queue, cache, cost settlement and worker: implemented as dormant, fixture-verified infrastructure. Live provider tests, pinned builds/secrets and scheduler/deployment deferred by founder.
4. Phase 4 — rich source normalization with provenance, SKU/price tiers and original price distinction, missing description enrichment/translation, image/media rehosting, optional OCR, private editable draft and validation; supplier images require rights and safe fetch. No public listing.
5. Phase 5 — merchant paste flow, mobile progress/resume, edit price/description/images/options, manual fallback, status/errors, short-link expansion and Expo Go tests.
6. Phase 6 — paid plans, selected legal billing rail, sandbox purchase/webhook/renewal/refunds and entitlement verification. No real subscriptions or charges until authorized.
7. Phase 7 — General physical catalogue publication, inventory/pricing/discounts, moderation, buyer discovery, checkout, fulfillment and returns; no Goodies/Stayz/Wallet changes unless a reviewed shared contract is necessary.
8. Phase 8 — live safe provider tests, staged allowlisted merchants, production monitoring and rollback, budget/founder reserve, applications and extraction toggles, real allowances, subscriptions and full deployment only after explicit founder approval.

Stop before Phase 4.
