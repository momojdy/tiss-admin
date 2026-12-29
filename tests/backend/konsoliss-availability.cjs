const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261229045949_konsoliss_availability.sql'),'utf8');
// Exercise the actual read-only offer projection with controlled rows and a fixed owner.
const projection=migration.split("'offers',")[1].split('));\nend $$;')[0];
(async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create schema private;
 create table private.konsoliss_konso_schedules(container_id int,cutoff_at timestamptz,departure_at timestamptz,enquiries_published boolean);
 create table public.konsoliss_containers(id int,container_number text,status text,container_type text,capacity_cbm numeric,warehouse_route_code text);
 create table public.konsoliss_booking_routes(code text,country text,region text,shipping_mode text,delivery text,service_verified boolean,requests_enabled boolean);
 create table public.konsoliss_container_assignments(container_id int,user_id int,is_current boolean,allocated_cbm numeric,loaded_cbm numeric);
 insert into private.konsoliss_konso_schedules values(1,now()+interval '1 day',now()+interval '2 days',true);
 insert into public.konsoliss_containers values(1,'test','filling','40HQ',68,'route');
 insert into public.konsoliss_booking_routes values('route','HT','PAP','LCL','pickup',false,true);
 insert into public.konsoliss_container_assignments values(1,10,true,3.5,1.2),(1,20,true,4,3),(1,10,false,100,100);`);
 const offers=async()=> (await db.query('select '+projection+') as offers from (select 10 actor) owner_context')).rows[0].offers;
 assert.deepEqual(await offers(),[]);
 await db.exec('update konsoliss_booking_routes set service_verified=true');
 const [o]=await offers();
 assert.equal(o.allocated_cbm,7.5);assert.equal(o.my_allocated_cbm,3.5);assert.equal(o.my_loaded_cbm,1.2);assert.equal(o.loaded_cbm,4.2);
 assert.equal(o.bookable_cbm,0);assert.equal(o.booking_status,'closed');
 await db.exec('update konsoliss_container_assignments set allocated_cbm=64.5 where user_id=20');
 assert.equal((await offers())[0].allocated_cbm,68);
 for(const sql of ["update konsoliss_containers set status='departed'","update private.konsoliss_konso_schedules set cutoff_at=now()","update private.konsoliss_konso_schedules set enquiries_published=false","update konsoliss_container_assignments set loaded_cbm=65 where user_id=20","update konsoliss_container_assignments set allocated_cbm=65 where user_id=20"]){
  await db.exec('begin;'+sql);assert.deepEqual(await offers(),[],sql);await db.exec('rollback');
 }
 console.log('PASS verified routes, aggregate and owner isolation, closed, full, invalid, cutoff and unpublished offers');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
