import * as Sentry from '@sentry/react-native';
import { Platform } from 'react-native';
import appConfig from '../../app.json';

const environment = process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? (__DEV__ ? 'development' : 'production');

Sentry.init({
  dsn: 'https://aedffd25f28f97be9055a5ff9531e655@o4512570391330816.ingest.us.sentry.io/4512570406666240',
  environment,
  release: Platform.OS === 'web'
    ? process.env.EXPO_PUBLIC_SENTRY_RELEASE ?? `wantiss-admin@${appConfig.expo.version}`
    : undefined,
  sendDefaultPii: false,
  tracesSampleRate: environment === 'production' ? 0.1 : 1,
  tracePropagationTargets: [],
  beforeBreadcrumb(breadcrumb) {
    if (['console', 'fetch', 'xhr', 'http'].includes(breadcrumb.category ?? '')) {
      return null;
    }
    return breadcrumb;
  },
});

export const wrapRoot = Sentry.wrap;
