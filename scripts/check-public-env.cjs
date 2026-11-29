// Runs before Expo creates a public bundle. Never prints configuration values.
function assertPublicEnvironment(environment) {
 const target=environment.EXPO_PUBLIC_WANTISS_ENVIRONMENT||'production';
 if(target!=='production')throw new Error('Select a verified Wantiss environment.');
 const expected='https://ycbirmgppwavorwudlrv.supabase.co';
 const configured=environment.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/,'');
 if(configured&&configured!==expected)throw new Error('Supabase URL does not match the selected Wantiss environment.');
 for (const [name,raw] of Object.entries(environment)) {
  const value=String(raw??'').trim();
  if (!name.startsWith('EXPO_PUBLIC_') || !value) continue;
  if (/SERVICE_ROLE|SECRET|PRIVATE_KEY/i.test(name) || /^(sb_secret_|sk_live_|sk_test_)/.test(value) || /-----BEGIN .*PRIVATE KEY-----/.test(value)) {
   throw new Error('Server credentials cannot be exposed through public app configuration. Check '+name+'.');
  }
  let jwtRole;
  if (value.split('.').length===3) {
   try { jwtRole=JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString('utf8')).role; } catch { /* Non-JWT public values are allowed. */ }
  }
  if (jwtRole==='service_role'||jwtRole==='supabase_admin') throw new Error('Privileged tokens cannot be exposed through '+name+'.');
  if (/SUPABASE.*(?:KEY|TOKEN)$/i.test(name)) {
   if (value.startsWith('sb_publishable_')) continue;
   let role;
   try { role=JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString('utf8')).role; } catch { /* Invalid keys are rejected without echoing the value. */ }
   if (role!=='anon') throw new Error('Use a Supabase publishable or legacy anon key for '+name+'.');
  }
 }
}
module.exports={assertPublicEnvironment};
if (require.main===module) assertPublicEnvironment(process.env);
