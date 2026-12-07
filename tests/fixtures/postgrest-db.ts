// Test-only PostgREST transport backed by the actual migrated PostgreSQL schema.
// Auth and road services are explicitly synthetic; SQL, RLS, RPCs and persistence are real.
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
const ident = (v: string) => {
  if (!/^[a-z_][a-z_0-9]*$/.test(v))
    throw new Error("Unsupported fixture identifier");
  return '"' + v + '"';
};
const param = (v: unknown) =>
  typeof v === "object" && v !== null ? JSON.stringify(v) : v;
export async function databaseTransport(
  users: Record<string, string>,
  provider: typeof fetch,
) {
  const db = new PGlite();
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
  );
  const folder = new URL("../../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(folder))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(new URL(file, folder), "utf8"));
  for (const uid of Object.values(users))
    await db.query("insert into auth.users(id) values($1)", [uid]);
  const calls: {
    table: string;
    method: string;
    role: string;
    owner?: unknown;
  }[] = [];
  const transport: typeof fetch = async (input, init) => {
    const url = new URL(String(input)),
      headers = new Headers(init?.headers);
    if (url.hostname !== "database.fixture.invalid")
      return provider(input, init);
    const token = headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
    const uid = users[token];
    if (url.pathname === "/auth/v1/user")
      return uid
        ? Response.json({
            id: uid,
            aud: "authenticated",
            role: "authenticated",
            email: "synthetic@example.invalid",
            app_metadata: {},
            user_metadata: {},
            created_at: new Date().toISOString(),
          })
        : Response.json(
            { message: "Invalid synthetic session" },
            { status: 401 },
          );
    const role =
      token === "fixture-server-only"
        ? "service_role"
        : uid
          ? "authenticated"
          : "anon";
    const method = init?.method ?? "GET",
      body = init?.body ? JSON.parse(String(init.body)) : null;
    const resource = url.pathname.replace("/rest/v1/", ""),
      rpc = resource.startsWith("rpc/"),
      table = resource.replace(/^rpc\//, "");
    calls.push({ table, method, role, owner: body?.user_id });
    try {
      // A transaction keeps role and auth.uid local while parallel API reads queue.
      const rows = await db.transaction(async (tx) => {
        await tx.exec(`set local role ${role}`);
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
          uid ?? "",
        ]);
        if (rpc) {
          const entries = Object.entries(body ?? {});
          return (
            await tx.query<{ value: unknown }>(
              `select public.${ident(table)}(${entries.map(([k], i) => `${ident(k)} => $${i + 1}`).join(",")}) as value`,
              entries.map(([, v]) => param(v)),
            )
          ).rows.map((r) => r.value);
        }
        const values: unknown[] = [],
          conditions: string[] = [];
        const bind = (v: unknown) => {
          values.push(v);
          return "$" + values.length;
        };
        for (const [key, value] of url.searchParams) {
          if (
            ["select", "order", "limit", "offset", "on_conflict"].includes(key)
          )
            continue;
          if (value.startsWith("eq."))
            conditions.push(`t.${ident(key)}=${bind(value.slice(3))}`);
          else if (/^(gt|gte|lt|lte)\./.test(value)) {
            const dot = value.indexOf("."),
              operator = { gt: ">", gte: ">=", lt: "<", lte: "<=" }[
                value.slice(0, dot)
              ]!;
            conditions.push(
              `t.${ident(key)}${operator}${bind(value.slice(dot + 1))}`,
            );
          } else if (value === "is.null")
            conditions.push(`t.${ident(key)} is null`);
          else if (value.startsWith("in.("))
            conditions.push(
              `t.${ident(key)} in (${value
                .slice(4, -1)
                .split(",")
                .map((v) => bind(v.replace(/^"|"$/g, "")))
                .join(",")})`,
            );
          else throw new Error("Unsupported fixture filter: " + key);
        }
        const where = conditions.length
          ? " where " + conditions.join(" and ")
          : "";
        if (method === "POST") {
          const entries = Object.entries(body);
          const sql = `insert into public.${ident(table)} (${entries.map(([k]) => ident(k)).join(",")}) values(${entries.map(([, v]) => bind(param(v))).join(",")})${headers.get("prefer")?.includes("resolution=ignore-duplicates") ? " on conflict do nothing" : ""} returning *`;
          return (await tx.query(sql, values)).rows;
        }
        if (method === "PATCH") {
          const set = Object.entries(body)
            .map(([key, value]) => `${ident(key)}=${bind(param(value))}`)
            .join(",");
          return (
            await tx.query(
              `update public.${ident(table)} t set ${set}${where} returning *`,
              values,
            )
          ).rows;
        }
        if (method === "DELETE")
          return (
            await tx.query(
              `delete from public.${ident(table)} t${where} returning *`,
              values,
            )
          ).rows;
        const selection = url.searchParams.get("select") ?? "*";
        let projection =
          selection.includes("(") || selection === "*"
            ? "t.*"
            : selection
                .split(",")
                .map((v) => "t." + ident(v))
                .join(",");
        if (table === "user_vehicles" && selection.includes("custom:"))
          projection +=
            ",coalesce((select jsonb_agg(jsonb_build_object('capability',c.capability)) from public.user_custom_charging_capabilities c where c.user_vehicle_id=t.id),'[]'::jsonb) as custom";
        if (table === "ev_variants" && selection.includes("models:"))
          projection += `,
          (select to_jsonb(s) from public.ev_data_sources s where s.id=t.source_id) as sources,
          (select to_jsonb(m)||jsonb_build_object('manufacturers',(select to_jsonb(mf) from public.ev_manufacturers mf where mf.id=m.manufacturer_id)) from public.ev_models m where m.id=t.model_id) as models,
          coalesce((select jsonb_agg(jsonb_build_object('capability',c.capability,'sources',(select to_jsonb(s) from public.ev_data_sources s where s.id=c.source_id))) from public.ev_charging_capabilities c where c.variant_id=t.id),'[]'::jsonb) as caps`;
        const order = url.searchParams.get("order");
        const ordering = order
          ? " order by " +
            order
              .split(",")
              .map((v) => {
                const [key, direction] = v.split(".");
                return (
                  "t." + ident(key) + (direction === "desc" ? " desc" : " asc")
                );
              })
              .join(",")
          : "";
        const limit = Number(url.searchParams.get("limit") ?? 1000),
          offset = Number(url.searchParams.get("offset") ?? 0);
        if (
          !Number.isInteger(limit) ||
          !Number.isInteger(offset) ||
          limit < 0 ||
          offset < 0
        )
          throw new Error("Unsupported fixture pagination");
        return (
          await tx.query(
            `select ${projection} from public.${ident(table)} t${where}${ordering} limit ${limit} offset ${offset}`,
            values,
          )
        ).rows;
      });
      const single = headers
        .get("accept")
        ?.includes("application/vnd.pgrst.object+json");
      const scalarRpc =
        rpc &&
        !["discover_charging_stations", "search_charging_stations"].includes(
          table,
        );
      const data = scalarRpc ? rows[0] : single ? rows[0] : rows;
      if (single && rows.length !== 1)
        return Response.json(
          { code: "PGRST116", message: "Single row required" },
          { status: 406 },
        );
      return Response.json(data ?? null, {
        status: method === "POST" ? 201 : 200,
      });
    } catch (error: any) {
      // This transport is only ever used with synthetic test records.
      return Response.json(
        { code: error.code ?? "FIXTURE_TRANSPORT", message: error.message },
        { status: error.code === "42501" ? 403 : 400 },
      );
    }
  };
  return { db, transport, calls };
}
