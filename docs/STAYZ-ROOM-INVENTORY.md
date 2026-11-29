# Stayz room inventory — 29 November 2026

Owner decisions: hotels offer room types with physical quantities; existing six seed listings/two unpaid pending requests are placeholders; Apple membership/store submission is deferred. Expo Go is the current supported functional-testing path. Payout/funding work stays deferred; platform fee remains 9%.

## Implemented contract

A hotel has room types with a name, quantity, guests per room and nightly/hourly/day-use/weekly rates. One booking selects one room type and 1–20 rooms of that type. Guest capacity is checked against room capacity times room count. Whole-property listings continue to support exclusive reservations. Shared taxes, cleaning fees, property calendar and extension rates remain property settings; extension charges multiply by booked room count.

Consumer property selection obtains a server quote for the chosen type/count/dates. Checkout gets a fresh accepted quote. Booking locks the listing before checking peak overlapping room occupancy and debiting the Wallet. Quotes snapshot room identity, name and count; later edits invalidate old quotes through the listing version. Same-day turnover uses half-open intervals. Cancellation releases reserved stock. Date changes/extensions retain the same type/count and recheck availability before approval and any additional debit/credit.

Merchant property cards expose Room types. Admin Units and rooms uses the same editor and protected server operations. Room edits cannot reduce quantity below peak active occupancy, reduce guest capacity below active bookings or disable a type with active bookings. Changes return the property to draft for approval, record an operations audit entry and notify current business members. Hotel publication requires active room types. Property settings cannot override room-derived starting rates/capacity.

The public listing view exposes active room types, with server-derived starting rates/capacity. Inactive types remain available only through authorized management reads. Customer and merchant booking DTOs include room snapshots; admin booking pages identify the selected rooms. Review eligibility and the five-photo limit remain tied to actual completion.

## Evidence

Room inventory is deployed within `20261129024348_stayz_core_release_room_inventory.sql`; its separately tested stage is retained under `tests/fixtures/stayz-release-stages/`. The full disposable PostgreSQL suite passes, including room rate/count checks, third-booking rejection for two-room inventory, cancellation release, quantity reduction denial, ownership isolation and date-amendment room preservation. A separate concurrency test launches three requests for two rooms and verifies exactly two bookings and two debits. The consumer Node suite now has 35 passing tests; the admin public-config suite has five, including rejection of non-main backend configuration. Both repos typecheck and Android/iOS exports pass. Stayz/vendor lint has zero errors and 36 advisory warnings.

The consumer CMS still represents 24 pages and now has 213 static labels across 36 groups. Room names/rates/quantities are merchant data, not CMS copy. Store signing/App Store acceptance is not claimed from Expo Go or bundle exports.

## Deployment status

Main Wantiss Supabase has the core room model and all seven release migrations applied. The maintenance worker is deployed, both 15-minute Cron jobs are active, and a server-authenticated invocation returned HTTP 200. The six placeholder properties are unpublished and two unpaid requests cancelled/tagged, with records retained and no Wallet movement.

Both applications are pinned to main. Production starts with genuine merchant properties/photos/coordinates and room types submitted and approved through the actual flow. Authenticated device acceptance and matching app release publication remain open; Apple/store distribution and payout/funding integrations remain deferred.
