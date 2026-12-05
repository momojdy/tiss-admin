# Phase 6.1 — remaining implementation and controlled acceptance

2026-12-05 UTC. **Remaining editor, measured-media registration and staff operations implementation delivered. The approved pilot media capability is enabled; real-account acceptance is pending; Phase 6.1 is not yet certified complete.** No Phase 3.2/6.2 work, public activation or application/Edge deployment.

## Verified starting state

The preceding read-only audit used consumer `efa0bdc` / admin `810f461`. Before implementation, actual main had advanced to consumer `ee9ac99` / admin `420b713` and primary Supabase had 486 migrations. The restricted preview/worker/mode/proof backend was already installed. The designated PH-only session/source was enrolled, two real candidates were current, and cron job 18 was processing cleanly. Those actions were performed in the preceding authorized continuation, not by this change. Its existing expiry remains **2026-12-06 12:36:38.058201 UTC**. Do not extend it or infer public release.

Concurrent Goodies-shortcut work (4.1 and 4.2–4.19) through consumer `c9e2295` / admin `69cb5c8` was preserved and merged; the affected homepage, original startup, editor and type checks were rerun. Its independent feature-entry policy was not replaced with discovery release checks.

## Delivered changes

1. **Actual Goodies cards in the Content Editor.** The phone preview now uses the exact shared card renderer, current source projections and current draft labels. Decorative result rectangles were removed. The preview does not navigate as a buyer, mutate listings or publish commercial records. The existing simulation control stays available, without the obsolete explanatory sentence claiming all populated results are decorative.
2. **Separate staff authorization with shared source assembly.** New authenticated invoker / guarded private definer `wantiss_goodies_discovery_editor_v1(uuid)` requires the existing live staff session and `goodies.ops` view permission. It reads only the current approved internal-preview source/market; no actor IDs, policy override or media flag are client inputs. Source freshness, standard-product/moderation/stock, merchant/region/schedule, original store key, price and exact measured media checks are shared with the consumer. The consumer wrapper retains its own audience/surface/release checks. Private helpers have no client execution grants.
3. **Bounded editor lifecycle.** The staff preview cancels old account/market/background reads, ignores late results, enforces a real ten-second failure deadline, observes monotonic cache expiry and renews before the existing five-second presentation deadline. Invalid, expired or unauthorized results cannot be made visible by selecting a simulated ready state. Current copy edits flow straight into the real card component.
4. **Genuine source media measurement registered.** Independently fetched the existing designated JPEG and verified exact authoritative size/ETag, full decode and SHA-256 receipt: **534,607 bytes, 1200 × 1200**. Reread source/object metadata unchanged. The already-tested guarded receipt operator registered exactly one private measurement, without changing the photo, source, release pointer or capabilities. No guessed proportions, screenshot or recompressed image was used.
5. **Worker/integrity alerts in existing Goodies Admin.** New guarded read-only `wantiss_goodies_preview_operations_v1()` distinguishes healthy, paused, closed and attention states. Failed/stalled jobs, stale candidates and wrong source scope surface in the existing staff status card as an accessible alert; raw job logs, actor IDs and private source data are omitted. Foreground refresh is bounded to 30 seconds and expired health claims are not presented as healthy. No external recipient or message channel was invented.
6. **Executed the reviewed media successor after founder approval.** `phase6_1_media_enable_operator.sql` appends an immutable media-enabled internal-preview revision, copies the same source, account/session and existing expirations, re-pins the existing job and reprojects only the designated source. It rejects deadline changes and leaves public discovery/search denied. The founder explicitly approved enabling the verified photo for this pilot in the current thread. The exact tested operation was executed on primary: immutable revision 2, the same one enrolled session and source, unchanged deadline, retained revision-1 history, two current reprojected listings and the existing job re-pinned. Public discovery/search remain denied. No new account or permission was enrolled.

Applied primary migrations, exact files mirrored in both main branches:

- `20261205134729_wantiss_goodies_staff_editor_preview.sql`
- `20261205135639_wantiss_goodies_preview_operations.sql`
- `20261205150346_wantiss_goodies_operations_observation_time.sql`

Core commits: consumer [146cb84](https://github.com/momojdy/tiss_tiss_beta/commit/146cb84), admin [c35669a](https://github.com/momojdy/tiss-admin/commit/c35669a). Lifetime guard commits: consumer `82efab1`, admin `b1975ee`. Applied migration files were not edited afterward.

The shared card now keys native/browser image requests by the verified object version without changing canonical source metadata. A real versioned Storage GET returned the exact registered bytes/ETag; the regression failed before the fix and passed afterward. Consumer contract/card tests (10), admin contract/parity/card tests (11), consumer Home (105) and admin Home (100) plus both TypeScript checks passed after this final rendering change.

The final shared decoder also rejects a page whose validity outlives any contained listing. The new regression failed before the fix and passed afterward; correctly bounded pages remain accepted.

## Integration matrix

| Workspace | Result |
|---|---|
| Consumer | Existing genuine For You feed/detail handoff retained; common contract adds strict staff-preview and operations decoding. No new customer screen, copy, market or checkout behavior. Existing Buyer/Business/Courier mode boundaries retained. |
| Tiss Admin | Real-card phone preview, live staff read endpoint, editable shared discovery labels and operational health/alert row. Existing CMS edit/publish permissions remain authoritative; no test publication to ordinary customers. |
| Vendor | Existing `goodies_vendor_save_product`, availability, moderation and source delete lifecycle remain authoritative. Trigger/CAS/withdrawal behavior and vendor regressions retained; no live price, stock or content edits by this task. |
| Supabase | Existing primary only; three tracked migrations and one guarded private measurement. Same approved PH pilot/session/source/expiry, current source projections and scheduled job. No new roles, account enrollment, market or public release. |
| Other feature adapters | The remaining 19 discovery feature integrations remain excluded. This does not implement or accept Phase 6.2–6.20. |

## Actual verification

- **Both full PostgreSQL 17.6 pipelines passed: 296 PASS markers each**, including intentionally repeated compatibility stages and migration parity checks. Not 296 unique scenarios. New groups cover seven staff editor cases, six worker-health/fault cases and five media-successor/measurement-time cases.
- Editor SQL: real session/staff permission, buyer denial, original source metadata/media, wrong market, unchanged buyer admission, stock/source revocation, replaced object version, expired session, helper/gateway grants and rollback.
- Operations SQL: healthy pilot, failed/stalled tick, stale candidate, wrong source scope, Business pause, closure, staff-only/no-session and grants. No real fault was injected into primary.
- Media successor SQL: reject expiry extension; preserve exact account/session/source/deadline, retain immutable history, re-pin job, reproject, give measured media only to enrolled buyer and retain public/no-session denials. Future verification timestamps remain hidden; fixture timing was aligned to the real separate registration transaction without weakening runtime checks.
- Final merged consumer Home/market/auth-boundary/host/hydration/mode/launcher/vendor/shortcut checks: **223 passed**. Full auth suite separately **36 passed**; overlaps are not summed as unique coverage.
- Final merged admin Home/market/editor/recovery/transport/navigation/auth checks: **212 passed**. Includes five actual editor-hook/composition cases and four actual operations-view cases.
- Both full TypeScript checks passed. Configured consumer lint and changed shared-contract ESLint passed. Consumer web and admin Android/iOS exports passed again against the final combined source after the shortcut merge.
- Current local Expo Doctor: **18/20**, with two remote metadata/schema service checks unavailable; no SDK patch mismatch was reported. The preceding exact dependency change had a recorded 20/20 CI result. Do not mislabel this fresh local diagnostic as 20/20.
- All **82** current deployed discovery/preview function bodies match final mirrored migrations. Every Phase 6.1 operator/test and shared contract checked for repository parity.
- `phase6_1_completion_verify.sql` actually passed in a **READ ONLY** primary transaction with explicit expected media `off`, then rerun successfully with `on` after the approved successor: exact proven PH scope, two current sources, registered image, 15 public and 15 no-session capability denials, 16 RLS tables, nine capture triggers, 16 gateway signatures, direct private/schema/column/function denial, new editor/operations no-session denial, foreign worker denial, healthy schedule and empty queue.
- Post-DDL security/performance/health advisors completed with unchanged wider-project warning groups. No new editor/operations warning appeared. Existing guidance: [anonymous definers](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [authenticated definers](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), [RLS init plans](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan), [permissive policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies), [duplicate indexes](https://supabase.com/docs/guides/database/database-linter?lint=0009_duplicate_index), [public extension](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public). Existing auth/legacy-RPC/extension/index/RLS findings were not bulk-modified or declared fixed.

Two simultaneous disposable Docker runs temporarily exhausted local storage during a final repeat, also interrupting one admin asset export. Removed only this task's generated artifacts and reused the identical existing admin dependency lock installation; reran the affected consumer SQL and admin exports successfully. Earlier media-successor fixture failure came from a future `clock_timestamp` measurement inside a transaction using earlier `now()`; explicit regression preserves that denial and models an already completed measurement for activation. Neither failure caused a primary source or release change.

[Machine-readable evidence](phase6_1_completion_evidence_20261205.json).

Initial pushed implementation CI completed successfully: [consumer SQL](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47531291487), [consumer scoped build](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47531291481), [consumer Expo validation](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47531291633), [admin SQL](https://github.com/momojdy/tiss-admin/actions/runs/47531313046), [admin validation](https://github.com/momojdy/tiss-admin/actions/runs/47531313116). These runs are pinned to consumer `cbc4226` / admin `639fc27`, before the final version-keyed image request change; do not claim they certify a later commit.

## State and acceptance boundary

| State | Evidence |
|---|---|
| Real eligible content | Two current source candidates; real merchant/product/store identity, original USD source contract. |
| Unauthorized / wrong scope | Buyer cannot use staff preview; no-session/private grants and other-market/source checks reject. |
| Stale / changed / revoked | Stock/source/object-version/session revocation and consumer compatibility checks pass; no stale offer is made current by the editor. |
| Loading / timeout / account change / background | Actual hook tests cover cancellation, non-cooperative late reads, hard timeout, expiry and staff/account/background transitions. |
| Worker failure / pause / integrity fault | SQL fault fixtures and actual staff component tests distinguish states and deliver an accessible alert; expired/malformed status never claims healthy. |
| Genuine client and CMS workflow | Founder chose the already-enrolled Expo Go session. Actual refresh/tap result is pending. Actual vendor/staff lifecycle and controlled CMS draft/preview/readback also need genuine authorized client evidence; no ordinary-customer CMS publication was made to satisfy a test. |

Primary checkpoint: **488 migrations, 16 private RLS tables, two current candidates, one registered 1200×1200 measurement, clean ref/scope queues and leases**. Existing job recorded **93 successful runs / zero failed** at 14:32:16 UTC, including four successful ticks after the media revision. Current revision 2 remains `internal_preview`, `allow_media=true`, `allow_search=false`, unchanged expiry, and zero public allowed capabilities. Homepage CMS versions remain zero.

**Phase 6 status:** Goodies is the one implemented adapter family (1/20 engineering integration coverage). Phase 6.1 acceptance remains **OPEN**, not 100% production-certified. The founder's existing Expo Go positive image/card/detail result and genuine client acceptance evidence are pending; the media decision is approved and applied. Finish those real-account checks and record the approved scope honestly; do not infer positive signed-in HTTP/device/vendor/staff/CMS behavior from operator SQL or fixtures. No deployment or new phase is authorized by this checkpoint.


Final timing correction — 15:05 UTC: a regression reproduced a completed cron event appearing newer than the transaction-start `serverTime`. The append-only correction uses the observation clock for health timestamps and expiry; existing policy, source, worker and grants remain unchanged. Both full PostgreSQL pipelines passed again (296 PASS markers each), including the previously failing event-order assertion. All 82 deployed discovery/preview bodies match the final mirrored migration sequence. The primary READ ONLY verifier passed again with expected media `on`. Primary now records 490 migrations (including the independently installed feature-entry registry), 126 successful scheduled ticks and zero failed at 15:05:11 UTC. Earlier snapshot counts above are historical observations.

The final image/carousel-compatible application commits also passed CI: consumer `4027827` [build](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47532981304) and [Expo validation](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47532981296); admin `0d8cb2b` [validation](https://github.com/momojdy/tiss-admin/actions/runs/47532989476). These precede only this SQL timing/test/documentation follow-up. The latest affected local Home suites passed 105 consumer / 100 admin, plus both TypeScript checks. Genuine Expo Go image/detail and authorized staff/vendor/CMS workflow evidence remains pending; no actual-client acceptance is inferred from these checks.
