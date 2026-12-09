const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const policy = read('src/monitoring/privacy.ts');
const {exports: privacy} = (() => {
  const module = {exports:{}};
  const code = ts.transpileModule(policy, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  new Function('module','exports',code.outputText)(module,module.exports);
  return module;
})();

const {scrubMonitoringEvent, validMonitoringSettings, verificationMessage} = privacy;
const privateMarker = 'synthetic-secret-or-customer-data';
const debugId = '12345678-abcd-ef12-1234-abcdef123456';

test('Expo and Deno use the same privacy policy', () => {
  assert.equal(read('supabase/functions/_shared/monitoringPrivacy.ts'), policy);
});

test('monitoring requires provisioned project, explicit environment and release', () => {
  const dsn = 'https://' + 'a'.repeat(32) + '@o4512570391330816.ingest.us.sentry.io/4512570405748736';
  assert.equal(validMonitoringSettings(dsn,'4512570405748736','test','test@sha').tracesSampleRate,1);
  assert.equal(validMonitoringSettings(dsn,'4512570405748736','production','test@sha').tracesSampleRate,.1);
  assert.equal(validMonitoringSettings(dsn,'4512570406666240','test','test@sha'),null);
  assert.equal(validMonitoringSettings(dsn,'4512570405748736','live','test@sha'),null);
  assert.equal(validMonitoringSettings(dsn,'4512570405748736','test',undefined),null);
  assert.equal(validMonitoringSettings(dsn.replace('https:','http:'),'4512570405748736','test','test@sha'),null);
});

test('errors keep deploy metadata, safe stack and Debug ID while removing customer and payment data', () => {
  const event = scrubMonitoringEvent({
    environment:'test',release:'app@sha',user:{email:privateMarker},request:{headers:{authorization:privateMarker},data:privateMarker},
    breadcrumbs:[{message:privateMarker}],extra:{payment:privateMarker},message:privateMarker,
    tags:{feature:'wallet',component:'consumer',customer:privateMarker},
    contexts:{sensitive:{wallet:privateMarker}},
    exception:{values:[{type:'TypeError',value:privateMarker,stacktrace:{frames:[{
      filename:'file:///Users/owner/src/monitoring/sentry.ts?payment='+privateMarker,
      function:'capture',lineno:8,colno:2,vars:{privateMessage:privateMarker},context_line:privateMarker,
    },{filename:'app:///index-0123456789abcdef.js'}]}}]},
    debug_meta:{images:[{type:'sourcemap',code_file:'https://localhost/_expo/static/js/web/index-0123456789abcdef.js?private='+privateMarker,debug_id:debugId}]},
  });
  assert.ok(!JSON.stringify(event).includes(privateMarker));
  assert.deepEqual(event.user,{ip_address:null});
  assert.deepEqual(event.tags,{feature:'wallet',component:'consumer'});
  assert.equal(event.exception.values[0].value,'Wantiss application error');
  assert.equal(event.exception.values[0].stacktrace.frames[0].filename,'app:///src/monitoring/sentry.ts');
  assert.equal(event.debug_meta.images[0].code_file,event.exception.values[0].stacktrace.frames[1].filename);
  assert.equal(event.debug_meta.images[0].debug_id,debugId);
});

test('sampled traces keep only controlled names and identifiers, and synthetic error copy is test-only', () => {
  const sample = {type:'transaction',transaction:'wantiss.edge.wantiss-public-content',
    contexts:{trace:{trace_id:'a'.repeat(32),span_id:'1'.repeat(16),data:{body:privateMarker}}},spans:[{data:{wallet:privateMarker}}],
    tags:{component:'backend',edge_function:'wantiss-public-content',http_status:'500'}};
  const event = scrubMonitoringEvent(sample);
  assert.ok(!JSON.stringify(event).includes(privateMarker));
  assert.equal(event.contexts.trace.trace_id,'a'.repeat(32));
  assert.equal(event.spans,undefined);
  assert.equal(scrubMonitoringEvent({...sample,transaction:'/checkout/'+privateMarker}),null);
  assert.equal(scrubMonitoringEvent({message:privateMarker}),null);
  const error = {exception:{values:[{type:'Error',value:verificationMessage}]}};
  assert.equal(scrubMonitoringEvent({...error,environment:'test'}).exception.values[0].value,verificationMessage);
  assert.notEqual(scrubMonitoringEvent({...error,environment:'production'}).exception.values[0].value,verificationMessage);
});
