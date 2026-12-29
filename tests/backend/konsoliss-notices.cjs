const {PGlite}=require('@electric-sql/pglite'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sql=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261229050543_konsoliss_record_notices.sql'),'utf8');
const u='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002';
(async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create schema private;create role authenticated;create role anon;
 create table public.user_settings(user_id uuid,language text,notification_preferences jsonb);
 create table private.goodies_push_config(id boolean,konsoliss_enabled boolean);
 create table public.notifications(user_id uuid,title text,body text,read boolean,feature_name text,notification_type text,destination text,metadata jsonb);
 create table public.konsoliss_booking_quotes(id uuid,customer_id uuid,status text,quote_version int);
 create table public.konsoliss_booking_orders(id uuid,customer_id uuid,status text);
 create table public.konsoliss_sourcing_requests(id uuid,customer_id uuid);
 create table public.konsoliss_sourcing_messages(request_id uuid,sender_kind text);
 create table public.konsoliss_sourcing_offers(request_id uuid);
 create table public.settings_support_requests(id uuid,user_id uuid,subject text);
 create table public.konsoliss_hub_documents(id uuid,customer_id uuid,published boolean);
 insert into private.goodies_push_config values(true,true);
 insert into public.user_settings values('${u}','ht','{}');
 insert into public.konsoliss_sourcing_requests values('${id}','${u}');
 insert into public.konsoliss_booking_orders values('${id}','${u}','held');
 insert into public.konsoliss_booking_quotes values('${id}','${u}','submitted',1);`);
 await db.exec(sql);
 await db.exec(`insert into konsoliss_sourcing_messages values('${id}','staff'),('${id}','customer');
 insert into konsoliss_sourcing_offers values('${id}');
 update konsoliss_booking_orders set status='reserved';update konsoliss_booking_orders set status='reserved';
 update konsoliss_booking_quotes set quote_version=2;update konsoliss_booking_quotes set quote_version=2;`);
 const allowed=async()=> (await db.query('select n.*,private.goodies_push_allowed(n) allowed from notifications n')).rows;
 const rows=await allowed();assert.equal(rows.length,4);
 assert.ok(rows.every(n=>n.user_id===u&&n.allowed&&Object.values(n.metadata)[0]===id));
 assert.ok(rows.some(n=>n.body.includes('mesaj')));
 await db.exec(`update user_settings set notification_preferences='{"konsoliss_push":false}'`);
 assert.ok((await allowed()).every(n=>!n.allowed));
 await db.exec(`update user_settings set notification_preferences='{}';update notifications set user_id='${id}'`);
 assert.ok((await allowed()).every(n=>!n.allowed));
 console.log('PASS transitions, staff messages, quotation inserts, localization, preferences, ownership and duplicate suppression');
 }finally{await db.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
