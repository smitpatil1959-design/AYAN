import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('PostgreSQL migration, provisioning, RLS and grants isolate two users',async()=>{
  const db=new PGlite()
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}'); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`)
    await db.exec(await readFile(new URL('../supabase/migrations/20261118134353_phase01_accounts.sql',import.meta.url),'utf8'))
    const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
    await db.query(`insert into auth.users(id,raw_user_meta_data) values($1,'{"full_name":"User A","role":"platform_administrator"}'),($2,'{"full_name":"User B"}')`,[a,b])
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${a}',false);`)
    assert.equal((await db.query('select * from public.profiles')).rows.length,1)
    assert.equal((await db.query('select * from public.user_preferences')).rows.length,1)
    assert.deepEqual((await db.query('select role from public.account_roles')).rows,[{role:'driver'}])
    assert.equal((await db.query('select * from public.profiles where id=$1',[b])).rows.length,0)
    assert.equal((await db.query('update public.profiles set full_name=$1 where id=$2 returning id',['Hacked',b])).rows.length,0)
    assert.equal((await db.query('update public.user_preferences set preferred_currency=$1 where user_id=$2 returning user_id',['USD',b])).rows.length,0)
    await assert.rejects(db.query('update public.profiles set id=$1 where id=$2',[b,a]))
    await assert.rejects(db.query(`insert into public.account_roles(user_id,role) values($1,'platform_administrator')`,[a]))
    await assert.rejects(db.query(`update public.account_roles set role='platform_administrator' where user_id=$1`,[a]))
    await assert.rejects(db.query(`delete from public.account_roles where user_id=$1`,[a]))
    await assert.rejects(db.exec('select ayan_private.provision_account()'))
    await db.query('update public.profiles set full_name=$1 where id=$2',['Updated A',a])
    await db.query('update public.user_preferences set preferred_currency=$1 where user_id=$2',['USD',a])
    assert.equal((await db.query<{full_name:string}>('select full_name from public.profiles')).rows[0].full_name,'Updated A')
    await assert.rejects(db.exec(`update public.user_preferences set notification_preferences='{"product_updates":"yes","journey_reminders":false}'`))
    await db.exec(`select set_config('request.jwt.claim.sub','${b}',false);`)
    assert.equal((await db.query<{full_name:string}>('select full_name from public.profiles')).rows[0].full_name,'User B')
    await db.exec('reset role; set role anon;')
    await assert.rejects(db.exec('select * from public.profiles'))
    await db.exec('reset role;')
    await db.query('delete from auth.users where id=$1',[a])
    assert.equal((await db.query('select * from public.profiles')).rows.length,1)
    assert.equal((await db.query('select * from public.account_roles')).rows.length,1)
  }finally{await db.close()}
})
