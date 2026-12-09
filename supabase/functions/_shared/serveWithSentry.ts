import * as Sentry from 'npm:@sentry/deno@11.24.0';
import {scrubMonitoringEvent, validMonitoringSettings} from './monitoringPrivacy.ts';

const settings = validMonitoringSettings(
  Deno.env.get('SENTRY_DSN'), '4512570406862848',
  Deno.env.get('SENTRY_ENVIRONMENT'), Deno.env.get('SENTRY_RELEASE'),
);

if (settings) {
  Sentry.init({
    ...settings,
    dataCollection: {userInfo:false, cookies:false, httpHeaders:false, httpBodies:[], urlQueryParams:false, databaseQueryData:false, stackFrameVariables:false, frameContextLines:0},
    defaultIntegrations: false,
    enableOpenTelemetrySetup: false,
    enableRuntimeChannelInjection: false,
    traceLifecycle: 'static',
    maxBreadcrumbs: 0,
    tracePropagationTargets: [],
    beforeSend: scrubMonitoringEvent,
    beforeSendTransaction: scrubMonitoringEvent,
  });
}

type Handler = (request: Request) => Response | Promise<Response>;
const edgeRuntime = globalThis as typeof globalThis & {EdgeRuntime?: {waitUntil(promise: Promise<unknown>): void}};

class WantissEdgeResponseError extends Error {
  constructor() {
    super('Wantiss Edge Function returned a server error');
    this.name = 'WantissEdgeResponseError';
  }
}

export function monitorEdgeRequest(name: string, handler: Handler): Handler {
  if (!settings) return handler;
  return async (request) => {
    try {
      return await Sentry.withIsolationScope(async scope => {
        scope.setTags({component:'backend', feature:name, edge_function:name});
        return await Sentry.startSpan({name:`wantiss.edge.${name}`, op:'http.server', forceTransaction:true}, async span => {
          try {
            const response = await handler(request);
            span.setStatus({code:response.status >= 500 ? 2 : 1});
            scope.setTag('http_status', String(response.status));
            if (response.status >= 500) {
              Sentry.captureException(new WantissEdgeResponseError());
            }
            return response;
          } catch (error) {
            span.setStatus({code:2});
            Sentry.captureException(error);
            throw error;
          }
        });
      });
    } finally {
      const delivery = Sentry.flush(1500).catch(() => false);
      if (edgeRuntime.EdgeRuntime) edgeRuntime.EdgeRuntime.waitUntil(delivery);
      else await delivery;
    }
  };
}

export const serveWithSentry = (name: string, handler: Handler) => Deno.serve(monitorEdgeRequest(name, handler));
