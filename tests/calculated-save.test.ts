import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { createClient } from "@supabase/supabase-js";
import { databaseTransport } from "./fixtures/postgrest-db";
import { costUser, costVehicle, costInput } from "./fixtures/truecost";
import { saveCalculated, canonicalPayload } from "../worker/calculated-save";
import type { Env } from "../worker/env";
import type { User } from "@supabase/supabase-js";
import {
  beginSaveRequest,
  completeSaveRequest,
  clearSaveRequests,
} from "../src/lib/saveRequests";

test("Retry payload canonicalization preserves arrays and normalizes object key ordering", () => {
  assert.equal(
    canonicalPayload({ b: [1, 2], a: "test" }),
    canonicalPayload({ a: "test", b: [1, 2] }),
  );
  assert.notEqual(canonicalPayload([1, 2]), canonicalPayload([2, 1]));
  assert.deepEqual(JSON.parse(canonicalPayload({ a: { x: 1 }, b: null })), {
    a: { x: 1 },
    b: null,
  });
});
test("Client retries reuse an uncertain save, isolate users, expire and reset after success/signout", () => {
  clearSaveRequests();
  const a = beginSaveRequest("a", "/saferoute/journeys", "{}", 0);
  assert.equal(
    beginSaveRequest("a", "/saferoute/journeys", "{}", 1).key,
    a.key,
  );
  assert.notEqual(
    beginSaveRequest("b", "/saferoute/journeys", "{}", 1).key,
    a.key,
  );
  assert.notEqual(
    beginSaveRequest("a", "/saferoute/journeys", '{"x":1}', 1).key,
    a.key,
  );
  completeSaveRequest(a);
  const b = beginSaveRequest("a", "/saferoute/journeys", "{}", 2);
  assert.notEqual(b.key, a.key);
  assert.notEqual(
    beginSaveRequest("a", "/saferoute/journeys", "{}", 1000000).key,
    b.key,
  );
  clearSaveRequests();
});
test("Real SQL unique keys and owner RLS make saved calculations replayable without duplicates or client attestation writes", async () => {
  const other = "66666666-6666-4666-8666-666666666666";
  const fixture = await databaseTransport(
    { one: costUser, two: other },
    async () => {
      throw new Error("Unexpected external request");
    },
  );
  const original = globalThis.fetch;
  globalThis.fetch = fixture.transport;
  try {
    await fixture.db.query(
      "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'suv','TEST','ONLY')",
      [costVehicle.id, costUser],
    );
    const app = new Hono<Env>();
    let computations = 0;
    app.use("*", async (c, next) => {
      const token = c.req.header("Authorization")?.slice(7) ?? "one";
      c.set("user", { id: token === "two" ? other : costUser } as User);
      c.set(
        "db",
        createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      );
      await next();
    });
    app.post("/save", async (c) => {
      const input = await c.req.json();
      const data = await saveCalculated(
        c,
        "charging_comparisons",
        input,
        async () => {
          computations++;
          return {
            name: input.name,
            input: costInput,
            snapshot: {},
            calculation_verified_at: new Date().toISOString(),
          };
        },
      );
      return c.json({ data }, 201);
    });
    app.onError((e, c) =>
      c.json(
        { error: e.message },
        "status" in e ? (e as { status: 409 }).status : 500,
      ),
    );
    const env = {
      SUPABASE_URL: "https://database.fixture.invalid",
      SUPABASE_PUBLISHABLE_KEY: "fixture",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
      ALLOWED_ORIGINS: "",
      API_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };
    const key = crypto.randomUUID();
    const send = (name = "TEST", token = "one", id = key) =>
      app.request(
        "/save",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "Idempotency-Key": id,
          },
          body: JSON.stringify({ name }),
        },
        env,
      );
    const first = await send();
    assert.equal(first.status, 201, await first.clone().text());
    const saved = (await first.json()).data;
    const replay = await send();
    assert.equal(replay.status, 201);
    assert.equal((await replay.json()).data.id, saved.id);
    assert.equal(replay.headers.get("Idempotency-Replayed"), "true");
    assert.equal(computations, 1);
    assert.equal((await send("different")).status, 409);
    assert.equal((await send("TEST", "two")).status, 503); // foreign EV rejected by SQL even in the privileged write
    const concurrentKey = crypto.randomUUID();
    const concurrent = await Promise.all([
      send("PARALLEL", "one", concurrentKey),
      send("PARALLEL", "one", concurrentKey),
    ]);
    assert.ok(concurrent.every((r) => r.status === 201));
    assert.equal(
      (await concurrent[0].json()).data.id,
      (await concurrent[1].json()).data.id,
    );
    assert.equal(
      (
        await fixture.db.query<{ n: number }>(
          "select count(*)::int as n from public.charging_comparisons",
        )
      ).rows[0].n,
      2,
    );
    assert.equal((await send("TEST", "one", "bad-key")).status, 400);
    await assert.rejects(
      fixture.db.query(
        "insert into public.charging_comparisons(user_id,name,input,snapshot,calculation_verified_at,request_id,request_hash) values($1,'TEST',$2,'{}',now(),$3,$4)",
        [costUser, JSON.stringify(costInput), key, "0".repeat(64)],
      ),
      /duplicate key/,
    );
    await assert.rejects(
      fixture.db.query(
        "insert into public.charging_comparisons(user_id,name,input,snapshot,calculation_verified_at,request_id) values($1,'TEST',$2,'{}',now(),$3)",
        [costUser, JSON.stringify(costInput), crypto.randomUUID()],
      ),
      /check constraint/,
    );
    await fixture.db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${costUser}',false);`,
    );
    await assert.rejects(
      fixture.db.query(
        "update public.charging_comparisons set request_hash=$1 where id=$2",
        ["0".repeat(64), saved.id],
      ),
      /permission denied/,
    );
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});
