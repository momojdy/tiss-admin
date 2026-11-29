const assert=require('node:assert/strict'),{test}=require('node:test');
const {assertPublicEnvironment}=require('../scripts/check-public-env.cjs');
const token=role=>'header.'+Buffer.from(JSON.stringify({role})).toString('base64url')+'.fake';
test('publishable and legacy anon keys are allowed',()=>{assert.doesNotThrow(()=>assertPublicEnvironment({EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',EXPO_PUBLIC_SUPABASE_ANON_KEY:token('anon')}))});
test('service-role and secret keys are rejected without echoing values',()=>{for(const value of [token('service_role'),'sb_secret_example','sk_live_example']){assert.throws(()=>assertPublicEnvironment({EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:value}),error=>{assert.equal(error.message.includes(value),false);return true})}});
test('private variable names are rejected while server-only variables remain private',()=>{assert.throws(()=>assertPublicEnvironment({EXPO_PUBLIC_SERVICE_ROLE_KEY:'sensitive-value'}),/cannot be exposed/);assert.doesNotThrow(()=>assertPublicEnvironment({SUPABASE_SERVICE_ROLE_KEY:'server-only-value'}))});

test('privileged JWTs cannot hide under a different public variable name',()=>{assert.throws(()=>assertPublicEnvironment({EXPO_PUBLIC_API_TOKEN:token('service_role')}),/Privileged tokens/);assert.throws(()=>assertPublicEnvironment({EXPO_PUBLIC_API_TOKEN:' sb_secret_example '}),/cannot be exposed/)});

test('builds accept only the main Wantiss backend',()=>{assert.doesNotThrow(()=>assertPublicEnvironment({EXPO_PUBLIC_SUPABASE_URL:'https://ycbirmgppwavorwudlrv.supabase.co'}));assert.throws(()=>assertPublicEnvironment({EXPO_PUBLIC_WANTISS_ENVIRONMENT:'staging',EXPO_PUBLIC_SUPABASE_URL:'https://ycbirmgppwavorwudlrv.supabase.co'}));assert.throws(()=>assertPublicEnvironment({EXPO_PUBLIC_SUPABASE_URL:'https://other.supabase.co'}));});
