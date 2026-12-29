# Sourcing+ Shopping Assistant — comparison and compact navigation

- Shopping Assistant uses two compact shortcut rows, with the existing marketplace marks, cart, requests, guide and Smart Sourcing link.
- The General-style Top control appears past 500 points of vertical scrolling and preserves selected references.
- Compare two or three market-visible General catalogue references: listed unit price/range, MOQ, availability, seller, category, MOQ scope, published tiers, option values, weight when supplied, and description. Unavailable fields remain explicitly unlisted. These are retail references, not supplier quotations.
- The comparison is responsive; two references fit the viewport, and three can scroll horizontally on narrow screens.
- The CMS contract includes 17 additional editable, translated labels; the admin preview mirrors consumer source files.
- No new provider calls or payment activation. Checkout remains confirmation-only.

Verification: catalogue mapping and CMS/preview regression tests; React Native Web interaction checks at widths 320, 375 and 430 in both themes.

## Reviewing quotations and request history · 30 December 2026

Migration 20261229192049 adds the ten-argument public.konsoliss_sourcing_offer contract for Buy for Me. Send the reviewed pricing revision and exact fee in cents. The server locks the staff-authorized request and rate, calculates the commission on the merchandise subtotal using the existing writer, and rejects a mismatch atomically. Previously issued quotations retain their historical prices. Smart Sourcing and legacy clients keep their original signatures.

If pricing changes, review the updated total and confirm it again. If the response is uncertain, refresh the request and check for an existing quotation before retrying. Recheck supplier changes with the customer. Do not start paid work or activate collection. Requests load 50 at a time with one extra row to determine whether more are available. Retry keeps previously loaded rows. Refresh if staff activity has reordered the queue.

Rollback verification covered stale rates, fee mismatches, incorrect owners and repeated supplier decisions with unpaid obligations. The staff component ran with controlled web adapters for pricing conflicts and 102 requests. Full native, live staff session and simultaneous write tests remain outstanding. The preview uses the consumer sourcing model. One unchanged step5.png used its prior manifest digest during the local sync check.
