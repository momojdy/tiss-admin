const test=require('node:test');
const assert=require('node:assert/strict');
const {BOOKING_COPY}=require('../src/features/admin/screens/content/konsolissPreview/bookingFields.ts');
const {bookingCopy,validBookingText}=require('../src/features/admin/screens/content/konsolissPreview/bookingCopy.ts');
test('the editor provides localized, slot-safe booking and checkout defaults for all five locales',()=>{
 assert.ok(Object.keys(BOOKING_COPY).length>=136);
 assert.ok(BOOKING_COPY['bookspace.heading']);
 for(const [key,source] of Object.entries(BOOKING_COPY)){
  for(const locale of ['en','fr','ht','es','zh-Hans']){
   const rendered=bookingCopy(locale,source);
   assert.ok(validBookingText(source,rendered),locale+' '+key);
   if(locale==='en'||locale==='fr'&&['Destination','Service'].includes(source))assert.equal(rendered,source);
   else assert.notEqual(rendered,source,locale+' '+key);
  }
 }
});
