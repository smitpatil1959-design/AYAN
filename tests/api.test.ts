import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { app } from '../worker/index'
import { profilePatch, preferencesPatch } from '../shared/contracts'
import { parseBody } from '../worker/routes/account'
import { requireAdministrator } from '../worker/middleware/auth'
import type { Env } from '../worker/env'

const env = { SUPABASE_URL:'',SUPABASE_PUBLISHABLE_KEY:'',ALLOWED_ORIGINS:'http://127.0.0.1:5173',API_RATE_LIMITER:{limit:async()=>({success:true})} }
test('health is public and reports missing configuration honestly',async()=>{const r=await app.request('/api/health',{},env);assert.equal(r.status,200);assert.equal((await r.json()).data.configured,false);assert.equal(r.headers.get('Cache-Control'),'no-store')})
test('all private endpoints reject requests without a bearer token',async()=>{for(const path of ['/auth/me','/profile','/preferences']){const r=await app.request('/api'+path,{},env);assert.equal(r.status,401);const body=await r.json();assert.equal(body.error.code,'UNAUTHORIZED');assert.ok(body.error.request_id)}})
test('rejects foreign origins and allows the configured origin',async()=>{assert.equal((await app.request('/api/health',{headers:{Origin:'https://evil.example'}},env)).status,403);const r=await app.request('/api/health',{headers:{Origin:'http://127.0.0.1:5173'}},env);assert.equal(r.headers.get('Access-Control-Allow-Origin'),'http://127.0.0.1:5173')})
test('preflight permits PATCH and Authorization without authentication',async()=>{const r=await app.request('/api/profile',{method:'OPTIONS',headers:{Origin:'http://127.0.0.1:5173','Access-Control-Request-Method':'PATCH','Access-Control-Request-Headers':'Authorization,Content-Type'}},env);assert.equal(r.status,204);assert.match(r.headers.get('Access-Control-Allow-Methods')??'',/PATCH/)})
test('rate limiter rejects traffic before authentication and fails closed if missing',async()=>{const r=await app.request('/api/profile',{}, {...env,API_RATE_LIMITER:{limit:async()=>({success:false})}});assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'60');assert.equal((await app.request('/api/profile',{}, {...env,API_RATE_LIMITER:undefined})).status,503)})
test('configured backend rejects a forged token through Supabase getUser',async()=>{const original=globalThis.fetch;let called=false;globalThis.fetch=async()=>{called=true;return new Response(JSON.stringify({message:'Invalid JWT',code:'bad_jwt'}),{status:401,headers:{'Content-Type':'application/json'}})};try{const r=await app.request('/api/profile',{headers:{Authorization:'Bearer forged'}},{...env,SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-key'});assert.equal(r.status,401);assert.ok(called);assert.ok(!(await r.text()).includes('Invalid JWT'))}finally{globalThis.fetch=original}})
test('schemas reject mass assignment, owner changes, unsafe URLs and malformed preferences',()=>{for(const value of [{role:'platform_administrator'},{id:'other',full_name:'Name'},{created_at:'now'},{}])assert.equal(profilePatch.safeParse(value).success,false);assert.equal(profilePatch.safeParse({avatar_url:'javascript:alert(1)'}).success,false);assert.equal(preferencesPatch.safeParse({user_id:'other',preferred_currency:'INR'}).success,false);assert.equal(preferencesPatch.safeParse({notification_preferences:{product_updates:true,journey_reminders:false,admin:true}}).success,false);assert.equal(profilePatch.safeParse({full_name:'Smit',country_code:'IN'}).success,true)})
test('body parser rejects malformed and oversized JSON even without Content-Length',async()=>{await assert.rejects(parseBody(new Request('https://test',{method:'PATCH',body:'{bad'}),profilePatch));await assert.rejects(parseBody(new Request('https://test',{method:'PATCH',body:JSON.stringify({full_name:'a'.repeat(9000)})}),profilePatch))})
test('administrator middleware ignores user metadata and verifies database roles',async()=>{const harness=new Hono<Env>();harness.use('*',async(c,next)=>{c.set('user',{id:'a',user_metadata:{role:'platform_administrator'}} as never);c.set('db',{from:()=>({select:()=>({eq:async()=>({data:[{role:'driver'}],error:null})})})} as never);await next()});harness.use('*',requireAdministrator);harness.get('/',c=>c.text('secret'));assert.equal((await harness.request('/')).status,403)})
test('authenticated profile updates use the verified owner, not caller-supplied IDs',async()=>{
  const original=globalThis.fetch;const owner='11111111-1111-4111-8111-111111111111';let databaseURL='';let databaseAuth=''
  globalThis.fetch=async(input,init)=>{const url=typeof input==='string'?input:input instanceof URL?input.href:input.url
    if(url.includes('/auth/v1/user'))return new Response(JSON.stringify({id:owner,email:'driver@example.com',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}),{headers:{'Content-Type':'application/json'}})
    databaseURL=url;databaseAuth=new Headers(init?.headers??(input instanceof Request?input.headers:undefined)).get('Authorization')??''
    return new Response(JSON.stringify({id:owner,full_name:'Updated'}),{headers:{'Content-Type':'application/json'}})
  }
  try{const bindings={...env,SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-key'}
    const r=await app.request('/api/profile?user_id=someone-else',{method:'PATCH',headers:{Authorization:'Bearer verified-token','Content-Type':'application/json'},body:JSON.stringify({full_name:'Updated'})},bindings)
    assert.equal(r.status,200);assert.ok(databaseURL.includes(`id=eq.${owner}`));assert.ok(!databaseURL.includes('someone-else'));assert.equal(databaseAuth,'Bearer verified-token')
    const bad=await app.request('/api/profile',{method:'PATCH',headers:{Authorization:'Bearer verified-token','Content-Type':'application/json'},body:JSON.stringify({id:'someone-else',full_name:'Updated'})},bindings);assert.equal(bad.status,400)
  }finally{globalThis.fetch=original}
})
