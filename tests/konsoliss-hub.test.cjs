const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../src/features/admin/screens/content/konsolissPreview');
const {previewHubApi,fixtureHub}=require(path.join(root,'hub/model.ts'));
test('Content Editor uses only the Hub fixture adapter',async()=>{
 const home=fs.readFileSync(path.join(root,'konsolissHomeScreen.tsx'),'utf8');
 assert.match(home,/previewHubApi as hubApi/);assert.match(home,/api=\{hubApi\} preview/);
 assert.doesNotMatch(home,/from '.\/hub\/api'/);
 assert.match(home,/HubBookingPreview/);
 assert.equal(await previewHubApi.load('preview'),fixtureHub);
});
