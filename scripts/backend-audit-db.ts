import { PGlite } from "@electric-sql/pglite";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import {
  costUser,
  costVehicle,
  costStation,
} from "../tests/fixtures/truecost.ts";
import { tripInput, tripResult } from "../tests/fixtures/saferoute.ts";
import { buildProof } from "../shared/journeyproof.ts";
const db = new PGlite();
const checks: any[] = [];
const record = (check: string, status: string, evidence: unknown) =>
  checks.push({ check, status, evidence });
try {
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
  );
  const files = (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files)
    await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
  record("All migrations apply to an isolated database", "PASS", {
    count: files.length,
    files,
  });
  const tables = await db.query(
    "select c.relname as table_name,c.relrowsecurity as rls,(select count(*)::int from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname) as policies from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by c.relname",
  );
  record(
    "RLS enabled on every public application table",
    tables.rows.every((r: any) => r.rls) ? "PASS" : "FAIL",
    tables.rows,
  );
  const functions = await db.query(
    "select n.nspname as schema,p.proname as name,p.prosecdef as security_definer,p.proconfig as settings,has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','ayan_private') and p.prosecdef order by n.nspname,p.proname",
  );
  record("Security-definer inventory", "INFO", functions.rows);
  const other = "66666666-6666-4666-8666-666666666666";
  await db.query("insert into auth.users(id) values($1),($2)", [
    costUser,
    other,
  ]);
  await db.query(
    "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'suv','AUDIT FIXTURE','ISOLATED ONLY')",
    [costVehicle.id, costUser],
  );
  const asUser = async (id: string) =>
    db.exec(
      `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false);`,
    );
  await db.exec("set role service_role");
  const journey = (
    await db.query<{ id: string }>(
      "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'ISOLATED AUDIT',$2,'{}') returning id",
      [costUser, JSON.stringify(tripInput)],
    )
  ).rows[0].id;
  const original = buildProof(
    tripResult(),
    "time",
    new Map([1, 2].map((i) => [costStation(i).id, costStation(i)])),
    costVehicle.paths,
    "suv",
  );
  const proof = (
    await db.query<{ id: string }>(
      "insert into public.journeyproof_summaries(user_id,journey_id,name,summary,calculation_verified_at) values($1,$2,'ISOLATED AUDIT',$3,now()) returning id",
      [costUser, journey, JSON.stringify(original)],
    )
  ).rows[0].id;
  await asUser(costUser);
  let status = "";
  try {
    const result = await db.query<{ status: string }>(
      "update public.journeyproof_summaries set summary=jsonb_set(summary,'{status}','\"MODEL_FEASIBLE\"') where id=$1 returning summary->>'status' as status",
      [proof],
    );
    status = result.rows[0]?.status || "";
  } catch {}
  record(
    "Direct owner writes cannot forge calculated JourneyProof status",
    status === "MODEL_FEASIBLE" ? "FAIL" : "PASS",
    {
      original_status: original.status,
      direct_database_status: status,
      scope:
        "isolated database; owner modifies own summary without calculation API",
    },
  );
  const share = (
    await db.query<{ id: string }>(
      "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,expires_at) values($1,$2,$3,now()+interval '1 day') returning id",
      [proof, costUser, other],
    )
  ).rows[0].id;
  await asUser(other);
  const received = (
    await db.query<{ value: any }>(
      "select public.received_journeyproof($1) as value",
      [share],
    )
  ).rows[0].value;
  record(
    "Shared readiness does not relay a forged owner status",
    received?.summary?.status === "MODEL_FEASIBLE" ? "FAIL" : "PASS",
    { recipient_observed_status: received?.summary?.status },
  );
  const foreign = (
    await db.query("select id from public.journeyproof_summaries where id=$1", [
      proof,
    ])
  ).rows.length;
  record(
    "Recipient cannot read raw owner summary",
    foreign === 0 ? "PASS" : "FAIL",
    { visible_owner_rows: foreign },
  );
  await db.exec("reset role;set role anon;");
  let denied = false;
  try {
    await db.query("select id from public.user_vehicles limit 1");
  } catch {
    denied = true;
  }
  record("Anonymous Garage table access denied", denied ? "PASS" : "FAIL", {});
  await db.exec("reset role");
  await db.exec(await readFile("docs/backend-readonly-audit.sql", "utf8"));
  record(
    "Read-only hosted audit SQL executes on migrated local schema",
    "PASS",
    {},
  );
} finally {
  await db.close();
}
await mkdir("scratch/backend-audit-20261120", { recursive: true });
await writeFile(
  "scratch/backend-audit-20261120/adversarial-database.json",
  JSON.stringify({ checks }, null, 2),
);
for (const row of checks)
  console.log(
    JSON.stringify({
      check: row.check,
      status: row.status,
      evidence:
        row.check.includes("inventory") || row.check.includes("every public")
          ? "See machine-readable report"
          : row.evidence,
    }),
  );

if (checks.some((row) => row.status === "FAIL")) process.exitCode = 1;
