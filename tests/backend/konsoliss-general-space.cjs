const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('node:fs');
const dir=__dirname+'/../../supabase/migrations/';
const sql=fs.readFileSync(process.argv[2]||dir+fs.readdirSync(dir).find(f=>f.endsWith('_konsoliss_general_space.sql')),'utf8');
(async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role authenticated; create role anon; create schema auth;
 create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''test.actor'',true),'''')::uuid';
 grant usage on schema auth to authenticated;
 create function public.konsoliss_warehouse_list(boolean,int,int) returns jsonb language sql as $$
 select case when $1 or $2<>1 or $3<>0 then null else current_setting('test.snapshot')::jsonb end $$;`);
 await db.exec(sql);
 const check=async()=> (await db.query('select public.konsoliss_general_space_check() as result')).rows[0].result;
 await db.exec('set role anon');await assert.rejects(check,/permission denied/);
 await db.exec('set role authenticated');await assert.rejects(check,/Authentication required/);
 await db.exec("set test.actor='10000000-0000-4000-8000-000000000001'");
 for(const [snapshot,expected] of [[{},null],[{bookings:[]},'book_space'],[{bookings:[{active_cbm:1,remaining_cbm:0}]},'book_space'],[{bookings:[{active_cbm:0,remaining_cbm:1}]},'book_space'],[{bookings:[{active_cbm:1,remaining_cbm:0},{active_cbm:.1,remaining_cbm:.01}]},'space_booked']]){
 await db.query("select set_config('test.snapshot',$1,false)",[JSON.stringify(snapshot)]);
 if(expected)assert.equal(await check(),expected);else await assert.rejects(check,/unavailable/);
 }
 console.log('General booking prerequisite passed');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
