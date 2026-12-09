// Mirrored to Tiss Admin and Supabase Edge. Keep this module runtime-independent.
type Frame = {
  filename?: string; abs_path?: string; function?: string; lineno?: number; colno?: number;
  instruction_addr?: string; image_addr?: string; in_app?: boolean;
};
type Exception = { type?: string; value?: string; stacktrace?: { frames?: Frame[] }; mechanism?: { handled?: boolean } };
type DebugImage = { type: string; code_file?: string; debug_file?: string; debug_id?: string; code_id?: string; image_addr?: string; image_size?: number };
type SafeEvent = {
  type?: string; event_id?: string; timestamp?: number; start_timestamp?: number; level?: string;
  release?: string; environment?: string; dist?: string; platform?: string; transaction?: string;
  tags?: Record<string, unknown>; exception?: { values?: Exception[] }; debug_meta?: { images?: DebugImage[] };
  contexts?: { trace?: { trace_id?: string; span_id?: string; parent_span_id?: string; op?: string; status?: string } };
};

const identifier = /^[a-z][a-z0-9_.-]{0,63}$/;
const knownTrace = /^wantiss\.(app\.start|feature\.[a-z][a-z0-9-]*|edge\.[a-z][a-z0-9-]*)$/;
const knownException = /^(Error|TypeError|RangeError|ReferenceError|SyntaxError|URIError|EvalError|WantissEdgeResponseError)$/;
export const verificationMessage = 'Wantiss isolated Sentry verification';

export function validMonitoringSettings(dsn: string | undefined, project: string, environment: string | undefined, release: string | undefined) {
  if (!dsn || !environment || !release || !['development','test','preview','staging','production'].includes(environment)) return null;
  if (!/^[a-z0-9][a-z0-9._@+/-]{0,119}$/i.test(release)) return null;
  try {
    const endpoint = new URL(dsn);
    if (endpoint.protocol !== 'https:' || endpoint.hostname !== 'o4512570391330816.ingest.us.sentry.io' ||
        endpoint.pathname !== '/' + project || !/^[a-f0-9]{32}$/i.test(endpoint.username) || endpoint.password || endpoint.port || endpoint.search || endpoint.hash) return null;
  } catch { return null; }
  return {dsn, environment, release, tracesSampleRate: environment === 'production' ? .1 : environment === 'test' ? 1 : .25};
}

function sourceFile(value?: string) {
  if (!value) return;
  const file = value.split(/[?#]/, 1)[0].replace(/\\/g, '/');
  const path = file.match(/(?:^|\/)((?:src|supabase\/functions|_expo\/static\/js|node_modules)\/[A-Za-z0-9_./@-]+\.(?:[cm]?[jt]sx?|bundle|hbc))$/)?.[1];
  if (path && !path.split('/').includes('..')) {
    return 'app:///' + (path.startsWith('_expo/static/js/') ? path.split('/').at(-1) : path);
  }
  const bundle = /(?:^|\/)(index(?:-[a-f0-9]{16,64}|\.[a-z]+)?\.(?:[cm]?[jt]sx?|bundle|hbc)|App\.tsx|main\.jsbundle)$/.exec(file)?.[1];
  if (bundle) return 'app:///' + bundle;
}

const address = (value?: string) => value && /^0x[a-f0-9]+$/i.test(value) ? value : undefined;
const hexId = (value?: string) => value && /^[a-f0-9]{16,32}$/i.test(value) ? value : undefined;
const debugId = (value?: string) => value && /^[0-9a-f-]{16,64}$/i.test(value) ? value : undefined;

function safeFrame(frame: Frame) {
  return {
    filename: sourceFile(frame.filename), abs_path: sourceFile(frame.abs_path),
    function: frame.function && /^[A-Za-z_$][\w.$<> ]{0,100}$/.test(frame.function) ? frame.function : undefined,
    lineno: frame.lineno, colno: frame.colno, in_app: frame.in_app,
    image_addr: address(frame.image_addr), instruction_addr: address(frame.instruction_addr),
  };
}

export function scrubMonitoringEvent<T extends object>(raw: T): T | null {
  const event = raw as SafeEvent;
  const transaction = event.type === 'transaction';
  if (transaction && (!event.transaction || !knownTrace.test(event.transaction))) return null;
  if (!transaction && !event.exception?.values?.length) return null;
  const tags = Object.fromEntries(Object.entries(event.tags ?? {}).filter(([key,value]) =>
    ['feature','component','edge_function','http_status'].includes(key) && typeof value === 'string' &&
    (key === 'http_status' ? /^\d{3}$/.test(value) : identifier.test(value))));
  const edgeFailure = !transaction && tags.component === 'backend' && tags.edge_function && Number(tags.http_status) >= 500;
  const trace = event.contexts?.trace;
  const images = event.debug_meta?.images?.map(image => ({
    type:image.type, code_file:sourceFile(image.code_file), debug_file:sourceFile(image.debug_file),
    debug_id:debugId(image.debug_id), code_id:debugId(image.code_id), image_addr:address(image.image_addr), image_size:image.image_size,
  }));
  const exceptions = event.exception?.values?.map(exception => ({
    type: exception.type && knownException.test(exception.type) ? exception.type : 'Error',
    value: exception.value === verificationMessage && event.environment === 'test' ? verificationMessage : 'Wantiss application error',
    mechanism: {handled:exception.mechanism?.handled, type:'generic'},
    stacktrace: exception.stacktrace?.frames ? {frames:exception.stacktrace.frames.map(safeFrame)} : undefined,
  }));
  return {
    type:event.type, event_id:event.event_id, level:event.level, timestamp:event.timestamp, start_timestamp:event.start_timestamp,
    release:event.release, environment:event.environment, dist:event.dist, platform:event.platform,
    // An explicit null opts out of SDK IP inference without retaining user identity.
    user:{ip_address:null},
    transaction:transaction ? event.transaction : undefined, tags,
    ...(edgeFailure ? {fingerprint:['supabase-edge-response',tags.edge_function,tags.http_status]} : {}),
    ...(exceptions ? {exception:{values:exceptions}} : {}),
    ...(images?.length ? {debug_meta:{images}} : {}),
    ...(trace?.trace_id && trace.span_id ? {contexts:{trace:{
      trace_id:hexId(trace.trace_id), span_id:hexId(trace.span_id), parent_span_id:hexId(trace.parent_span_id),
      op:trace.op && identifier.test(trace.op) ? trace.op : undefined,
      status:trace.status && identifier.test(trace.status) ? trace.status : undefined,
    }}} : {}),
  } as T;
}
