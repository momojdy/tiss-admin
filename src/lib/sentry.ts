import 'react-native-url-polyfill/auto';
import * as Sentry from '@sentry/react-native';
import {scrubMonitoringEvent, validMonitoringSettings} from '../monitoring/privacy';

const component = 'admin';
const settings = validMonitoringSettings(
  process.env.EXPO_PUBLIC_SENTRY_DSN, '4512570406666240',
  process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT, process.env.EXPO_PUBLIC_SENTRY_RELEASE,
);

if (settings) {
  Sentry.init({
    ...settings,
    enableNativeCrashHandling: false,
    enableWatchdogTerminationTracking: false,
    enableNdk: false,
    sendDefaultPii: false,
    enableAutoSessionTracking: false,
    enableAutoPerformanceTracing: false,
    enableAppStartTracking: false,
    enableNativeFramesTracking: false,
    enableStallTracking: false,
    enableLogs: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    tracePropagationTargets: [],
    maxBreadcrumbs: 0,
    integrations: defaults => defaults.filter(integration => !['Breadcrumbs', 'HttpContext', 'NativeDeviceContext', 'DeviceContext', 'ModulesLoader'].includes(integration.name)),
    beforeSend: scrubMonitoringEvent,
    beforeSendTransaction: scrubMonitoringEvent,
    initialScope: {tags:{component, feature:'auth'}},
  });
}

const startup = settings ? Sentry.startInactiveSpan({name:'wantiss.app.start', op:'app.start', forceTransaction:true}) : undefined;

export function traceFeature(feature: string) {
  if (!settings) return;
  startup?.end();
  Sentry.setTag('feature', feature);
  const span = Sentry.startInactiveSpan({name:`wantiss.feature.${feature}`, op:'ui.feature', forceTransaction:true});
  return () => span.end();
}

export const wrapRoot = (app: React.ComponentType<Record<string, unknown>>) => settings ? Sentry.wrap(app) : app;
