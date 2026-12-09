# Tiss Admin Sentry monitoring

Tiss Admin uses the existing `wantiss-admin` project in the `wantiss` organization and US region. The Expo SDK is `@sentry/react-native` 8.28.0 for Expo SDK 58. `index.ts` initializes it before registering the root. The Admin shell tags the current registered section and traces its visit. The shared `wantiss-public-content` Edge entry reports to the existing `wantiss-backend` project through the same Deno wrapper as Consumer.

Set `EXPO_PUBLIC_SENTRY_DSN` to the Admin project’s existing client DSN. Set an explicit `EXPO_PUBLIC_SENTRY_ENVIRONMENT` and a release string such as `wantiss-admin@0.9.0+<git-sha>` in `EXPO_PUBLIC_SENTRY_RELEASE`. Native builds and source map uploads use the same string through `SENTRY_RELEASE`. Configure `SENTRY_AUTH_TOKEN` only in the artifact upload or build environment. The client applies the shared privacy filter to errors and traces. Native crash capture is disabled because standalone native crash reports cannot pass that filter.

The Admin SDK sent a real synthetic error and startup trace from the actual app root in a disposable Chromium export. The outgoing bodies excluded a synthetic sensitive marker, user fields and request details. Android, iOS and the disposable web build generated maps with Debug IDs. Artifact uploads and installed-device verification remain open. [Admin error](https://wantiss.sentry.io/issues/WANTISS-ADMIN-1) · [Startup trace](https://wantiss.sentry.io/explore/traces/trace/5783a057fe694c929d818a37396b6b43)

Run `node --test tests/sentry-privacy.test.cjs` for the application/Edge privacy contract. See the [paired configuration and release guide](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/monitoring/SENTRY.md).

## Admin file inventory

- `.github/workflows/admin-validation.yml`, `README.md`, and `docs/monitoring/SENTRY.md`
- `app.config.js`, `metro.config.js`, and `src/features/admin/AdminApp.tsx`
- `app.json`
- `src/lib/sentry.ts` and `src/monitoring/privacy.ts`
- `tests/sentry-privacy.test.cjs`
- `supabase/functions/deno.json`, `supabase/functions/deno.lock`, `supabase/functions/_shared/serveWithSentry.ts`, `supabase/functions/_shared/monitoringPrivacy.ts`, and `supabase/functions/wantiss-public-content/index.ts`
