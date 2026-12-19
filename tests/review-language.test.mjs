import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {reviewRows,reviewText} from '../src/features/admin/lib/reviewText.ts';
test('Reviewer and access labels preserve placeholders across all locales',()=>{
 const tokens=text=>(text.match(/\{\w+\}/g)??[]).sort();
 assert.equal(new Set(reviewRows.map(row=>row[0])).size,reviewRows.length);
 for(const [key] of reviewRows)for(const locale of ['en','fr','ht','es','zh-Hans']){
  const text=reviewText(locale,key);
  assert.ok(text.trim());
  assert.deepEqual(tokens(text),tokens(key));
  if(locale!=='en')assert.notEqual(text,key,key);
 }
});
test('Approvals and rejections keep distinct meanings and stable RPC values',()=>{
 for(const locale of ['en','fr','ht','es','zh-Hans']){
  assert.notEqual(reviewText(locale,'Approve review'),reviewText(locale,'Reject review'));
  assert.notEqual(reviewText(locale,'Review approved.'),reviewText(locale,'Review rejected.'));
  assert.equal(reviewText(locale,'Highshop'),'Highshop');
 }
 const source=readFileSync('src/features/admin/screens/people/WalletReviews.tsx','utf8');
 assert.ok(source.includes("p_decision: approval ? 'approved' : 'rejected'"));
 assert.ok(source.includes("identity ? 'decide_wallet_identity' : 'decide_wallet_withdrawal_review'"));
 assert.ok(source.includes("hasServerPermission('wallet.kyc.review', 'manage')"));
});
