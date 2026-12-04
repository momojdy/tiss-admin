# Phase 2.6 — Channel loading and error handling

Date: 2026-12-05 Asia/Manila. Scope: 2.6 in PHASE_2_1_CHANNEL_SELECTION.md, preserving the approved Home visual restoration, 2.4 scrolling and 2.5 private session cache. Main only.

## Delivered
- Shared recovery policy and host-owned useChannelContent controller now expose a resource plus guarded retry and refresh callbacks. Consumer Home connects retry/refresh callbacks to existing state surfaces, not a new screen. Refresh is an explicit first-page read, bypasses cache and retains valid same-context nonempty results while loading. Existing ready-state refresh gesture remains reserved for Phase 9. Partial and terminal-empty states can initiate a refresh where appropriate. No fabricated results.
- Typed retryable errors (RATE_LIMITED, TEMPORARY_FAILURE, UNAVAILABLE) expose recovery. Server retryAfterSeconds uses monotonic deadline, disables the action accessibly, and survives channel switches within the same active cache scope. No automatic retry loop; repeated/stale callbacks are rejected by committed-render token and single-flight request lifecycle. Cooldown metadata holds no page and is discarded with the session/cache scope; server remains responsible for rate enforcement across scope changes/restarts.
- Typed transient rate/temporary failures and known timeouts can retain nonempty, same-context data only while the existing cache/validity deadline remains valid. Error with data becomes error without data when expired, without automatic retry. Unclassified transport failures fail closed for retention; hard authorization/context failures purge cache; market unavailable does not grant access. Permission/auth failures are not treated as a market selection problem. In-flight work/timers cancelled on channel/context/lifecycle cleanup.
- Existing 14 shared visual designs and 30 CMS fields preserved, with generic unavailable copy avoiding inaccurate country-only claims. Disabled retry button uses existing styling/copy, accessibility state. Without a verified populated renderer, error/partial/loading messages remain truthful instead of collapsing into pending. Admin state simulation retains existing geometric samples and recovery transitions, not real customer data. No actual provider registered, no production feed renderer, append request, server context issuance, pull gesture, new permissions, schema changes, dependency changes, CMS publication, merchant changes or deployment.

## State coverage
| State | Implementation and verification scope |
|---|---|
| Pending / idle | Existing no-source/idle design; no false empty |
| Loading | Existing market/CMS and channel initial read state; controlled transport |
| Ready / empty | Validated first-page resource; existing empty recovery; real populated rendering deferred |
| Refreshing | Real controller transition with valid prior page; explicit refresh callback; populated renderer/gesture deferred |
| Loading more | Existing footer design and preview; append belongs to later discovery/pagination |
| Partial | Validated partial result and recovery callback, no cache reuse |
| Error empty / error with data | Typed errors, explicit retry, cooldown, expiry, retained-data validation |
| Offline / unavailable / permission denied | Existing connectivity and permission/market protections; hard context errors clear private pages |
| Stale | Expired page suppression, fresh request on successful-page expiry; failed refresh does not loop |

All 14 states remain selectable in Content Editor; new disabled retry state uses existing label and same button. No new customer copy fields; generic unavailable default is editable. Actual device visual verification, live authenticated provider/rendering, append, locale publication and server-side rate enforcement remain outstanding. Decisions: no background retry; honor retry delay within active scope; conservative retention only for typed transient or known timeout, never unknown/auth errors. Preserve 2.5 60-second/four-page policy.

## Repository evidence
- Consumer [a721548](https://github.com/momojdy/tiss_tiss_beta/commit/a7215487930797551959751ae75155b84f330c7f), [f3ca77d](https://github.com/momojdy/tiss_tiss_beta/commit/f3ca77d042bd69172b674532b1e9cba6d1f6fb28).
- Admin [8d32a8c](https://github.com/momojdy/tiss-admin/commit/8d32a8ca5898b9b8e5a6106df415674268e4f191), [78f2a1a](https://github.com/momojdy/tiss-admin/commit/78f2a1a9e98991a57c0492308443a1ac180a28e8).
- Byte-identical shared source verified: recovery 57fc93005c99a2eb72fed52882e46184cd0cf5dc, cache 1b3661dbd1f36a53dcb2e4859ed7207602f37a15, content 5408b4e4f8da3669be2b29d7b477183166309dbf, hook 7cc8c44e1a95988957fda93e9b673325e420ddfe, surface 497c545a22e107322ab1af2df0b1ac5350d23180, state model 21792369f07fb49eb6d1b694d3dbeb5c03aee8d2, CMS contract 76377ba39d948cdf2f25cb13e2b8a83e089e3c7c.
- Expanded executable hook test exercises controlled transport, mock React lifecycle, deterministic timers, cache/refresh, duplicate taps, rate limit across revisit, successful retry, retention expiry, no automatic error retry, authorization purge and cleanup. Added shared disabled-retry/accessibility test and updated missing-renderer expectations. Existing 14-state/30-field tests and parity regressions retained.
- Final [Consumer 47435118795](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47435118795) and [Admin 47435145107](https://github.com/momojdy/tiss-admin/actions/runs/47435145107): Home/host and Admin parity regression and both TypeScript steps passed; final exports pending at checkpoint. [Broader consumer Expo 47435118760](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47435118760). Earlier Consumer 47434897984 passed (127/127 Home/host, 63/63 Konsoliss, TypeScript/web export), not proof of later commit. Services 47434897898 failed (prior unrelated issue); no claim of Expo Doctor resolution.

Phase 2 implementation 6/8 (75%); remaining 2.7 administrative channel controls and 2.8 gesture verification. No new founder decision required for 2.6. Stop before 2.7. No deployment.

## Final scoped acceptance

Consumer final CI 47435118795 SUCCESS: 128/128 Home/market/channel/auth/host tests, 63/63 Konsoliss tests, TypeScript and web export passed. Admin final CI 47435145107 SUCCESS: 89/89 Home/market/channel/parity, 74/74 Goodies admin, 12/12 Konsoliss, isolated integration, TypeScript and Android/iOS exports passed. Zero failures/skips in these suites. The expanded hook test and disabled-retry accessibility test passed in each. Broader Expo workflow 47435118760 passed lint, TypeScript, web export, Chrome mount, Edge and settlement jobs, but Expo Doctor failed; final overall conclusion was not yet available at readback. No claim of full production readiness. Native device/live feed acceptance remains outstanding. Phase 2.6 scoped automated acceptance passed; 6/8 packages implemented (75%). Stop before 2.7.
