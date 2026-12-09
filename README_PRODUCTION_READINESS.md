# Tiss Admin production readiness

## Addendum 01 · Feature Color Palette

Content Studio uses the shared Wantiss CMS for feature color publication. Editors can inspect the active palette, edit visual and HEX values by appearance, preview unread indicators, and save their own draft. Staff with publishing permission can publish a saved draft. The publication history lets staff stage a feature’s original defaults or a previously published appearance pair for a new publication.

The shared migration is `20261209060000_wantiss_feature_palettes.sql` in both repositories. Tiss Admin’s baseline is `ad372647456a3b9edd2eb9fa567b9e51c8fc8b8e`. The consumer baseline is `2cc8f24bc5aa680a0a951d1b2950ab97eb5209a7`.

- [Shared production-readiness README](https://github.com/momojdy/tiss_tiss_beta/blob/main/README_PRODUCTION_READINESS.md)
- [Design system register](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/DESIGN_SYSTEM_LOCK.md)
- [Shared component inventory](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/SHARED_COMPONENT_INVENTORY.md)
- [CMS coverage matrix](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/CMS_SURFACE_REGISTRY.md)
- [Placeholder removal register](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/MASTER_PLACEHOLDER_REGISTER.md)

The isolated backend check runs with `node tests/backend/feature-palettes.cjs`. It uses the consumer checkout at `../tiss_tiss_beta` or the path in `WANTISS_CONSUMER_ROOT` to apply the existing CMS dependencies and compare migration bytes. Installed-device acceptance and application of the shared migration are release gates.
