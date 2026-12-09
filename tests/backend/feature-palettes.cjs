const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {PGlite} = require('@electric-sql/pglite');

const adminRoot = path.resolve(__dirname, '../..');
const consumerRoot = process.env.WANTISS_CONSUMER_ROOT || path.resolve(adminRoot, '../tiss_tiss_beta');
const key = 'wantiss.feature-palettes';
const migration = '20261209060000_wantiss_feature_palettes.sql';
const load = (root, file) => readFileSync(path.join(root, 'supabase/migrations', file), 'utf8');
const owner = '10000000-0000-4000-8000-000000000001';
const editor = '10000000-0000-4000-8000-000000000002';
const otherAdmin = '10000000-0000-4000-8000-000000000003';
const consumer = '10000000-0000-4000-8000-000000000004';
const pending = '10000000-0000-4000-8000-000000000006';
const expired = '10000000-0000-4000-8000-000000000005';
const document = (baseVersion, features = {}) => ({schema: 1, baseVersion, features});

async function verify() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage; create schema private;
      grant usage on schema auth to authenticated, anon;
      create table auth.users(id uuid primary key, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
      create table storage.objects(bucket_id text, name text);
      create function storage.foldername(name text) returns text[] language sql as $$select string_to_array(name,'/')$$;
    `);
    await db.exec(load(consumerRoot, '20261024000600_wantiss_admin_cms_security_foundation.sql'));
    await db.exec(load(consumerRoot, '20261024111421_wantiss_invite_cms_lifecycle_security.sql').split('create or replace function public.wantiss_admin_save_cms_draft')[1]
      .split('create or replace function public.wantiss_admin_upsert_asset')[0]
      .replace(/^/, 'create or replace function public.wantiss_admin_save_cms_draft'));
    await db.exec(load(consumerRoot, '20261031191833_protect_goodies_financial_settings_from_cms_publish.sql'));
    await db.exec(`alter table public.wantiss_admin_staff add column invited_at timestamptz,
      add column invitation_expires_at timestamptz;`);
    await db.exec(load(consumerRoot, '20261117155800_goodies_admin_invitation_accepted_server_side.sql'));
    const candidate = load(adminRoot, migration);
    assert.equal(candidate, load(consumerRoot, migration), 'shared migration parity');
    await db.exec(candidate);

    for (const id of [owner, editor, otherAdmin, consumer, expired, pending]) {
      await db.query('insert into auth.users values($1,now())', [id]);
    }
    await db.query(`insert into wantiss_admin_staff(user_id,display_name,status,role)
      values($1,'Owner','active','super_admin'),($2,'Editor','active','staff'),
      ($3,'Other editor','active','super_admin'),($4,'Expired editor','active','staff')`, [owner,editor,otherAdmin,expired]);
    await db.query(`insert into wantiss_admin_staff(user_id,display_name,status,role,invited_at,invitation_expires_at)
      values($1,'Pending invitation','active','super_admin',now(),now()+interval '1 day')`,[pending]);
    await db.query(`insert into wantiss_admin_permission_grants(staff_user_id,permission_key,access_level,granted_by,expires_at,reason)
      values($1,'content.manage','edit',$3,null,'Isolated candidate fixture'),
      ($2,'content.manage','edit',$3,now()-interval '1 day','Isolated candidate fixture')`, [editor,expired,owner]);

    async function role(user) {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);
      await db.exec(user?'set role authenticated':'set role anon');
    }
    const rows = async () => (await db.query(
      'select id,version,status,payload from wantiss_cms_content where content_key=$1 order by version', [key],
    )).rows;
    const save = async payload => (await db.query('select wantiss_admin_save_cms_draft($1,$2,$3) as id', [key,'en',payload])).rows[0].id;
    const publish = id => db.query('select wantiss_admin_publish_cms_version($1)',[id]);

    await role(consumer);
    await assert.rejects(save(document(0)), /Not authorized/);
    await assert.rejects(db.query('delete from wantiss_cms_content'),/permission denied/);
    await role(expired);
    await assert.rejects(save(document(0)), /Not authorized/);
    await role(pending);
    await assert.rejects(save(document(0)), /Not authorized/);
    await role(owner);

    for (const invalid of [document(0,{goodies:{light:{menuOpacity:2}}}), document(0,{goodies:{light:{menuIcon:'#G01234'}}}),
      document(0,{bogus:{}}), document(0,{goodies:{night:{}}}), document(0,{goodies:{light:{menuText:null}}}),
      document(0,{goodies:{light:{notification_route:'#111111'}}})]) {
      await assert.rejects(save(invalid), error => error.code === '22023');
    }

    const initial = document(0,{goodies:{light:{menuBackground:'#DEADBE',menuOpacity:0},dark:{messageIndicator:'#123456'}}});
    const first = await save(initial);
    const stale = await save(document(0,{stayz:{dark:{menuIcon:'#FEDCBA'}}}));
    assert.equal((await rows()).length,2);
    await role(otherAdmin);
    assert.deepEqual(await rows(),[]);
    await assert.rejects(publish(first),/draft author/);
    await role(null);
    assert.deepEqual(await rows(),[]);
    await assert.rejects(save(document(0)),/permission denied/);

    await role(owner);
    await publish(first);
    await assert.rejects(publish(stale), error => error.code === '40001');
    assert.equal((await rows()).find(row=>row.status==='published').id,first);
    await assert.rejects(db.query('select wantiss_admin_archive_cms_version($1)',[first]),/restore defaults or history/);
    await role(consumer);
    assert.deepEqual((await rows()).map(({id})=>id),[first]);
    await role(editor);
    const unapproved = await save(document(1));
    await assert.rejects(publish(unapproved),/Not authorized/);
    assert.deepEqual((await rows()).map(({id})=>id),[first,unapproved]);

    await role(owner);
    const reset = await save(document(1));
    await publish(reset);
    const resetRow = (await rows()).find(row=>row.status==='published');
    assert.deepEqual(resetRow.payload.features,{});
    const rollback = await save(document(resetRow.version,initial.features));
    await publish(rollback);
    await role(null);
    const visible = await rows();
    assert.equal(visible.length,1);
    assert.deepEqual(visible[0].payload.features,initial.features);
    assert.ok(visible[0].version>resetRow.version);

    await role(owner);
    const all = await rows();
    assert.deepEqual(all.filter(row=>row.status==='archived').map(row=>row.id),[first,reset]);
    assert.equal((await db.query("select count(*)::int as n from wantiss_admin_audit_log where action='cms_content_published'")).rows[0].n,3);
    console.log('PASS: actual CMS RPCs and palette migration enforce anonymous/public visibility, private drafts, permissions, validation, stale-write protection, atomic reset, history and rollback.');
  } finally {
    await db.close();
  }
}

verify().catch(error=>{console.error(error);process.exitCode=1;});
