import { Hono } from "hono";
import { saveCalculated } from "../calculated-save";
import type { Context } from "hono";
import { z } from "zod";
import type { Env } from "../env";
import { fail } from "../errors";
import { parseBody } from "./account";
import { journeyInput, saveJourney } from "../../shared/saferoute";
import { routingConfig } from "../routing-provider";
import { indianPlaces } from "../place-provider";
import { planJourney } from "../saferoute-service";
import { trustedStorage, requireVerifiedCalculation } from "../trusted-storage";

export const saferoute = new Hono<Env>();
export function checkJourneySnapshot<T>(snapshot: T): T {
  if (new TextEncoder().encode(JSON.stringify(snapshot)).byteLength > 1500000)
    fail(
      413,
      "JOURNEY_TOO_LARGE",
      "This detailed route is too large to save as one journey. Try shorter endpoints.",
    );
  return snapshot;
}
const id = (value: string) => {
  const p = z.uuid().safeParse(value);
  if (!p.success) fail(400, "INVALID_ID", "Invalid journey identifier.");
  return p.data;
};
function dbError(error: unknown) {
  if (error)
    fail(
      503,
      "JOURNEYS_NOT_READY",
      "Journey storage is unavailable. Apply the current database migrations, including secure calculated storage, and try again.",
    );
}
saferoute.get("/config", (c) => {
  let configured = false;
  try {
    routingConfig(c.env);
    configured = true;
  } catch {
    /* Publicly return capability, never credentials or endpoint details. */
  }
  return c.json({
    data: {
      configured,
      provider: "openrouteservice",
      requires_authorization: true,
    },
  });
});
saferoute.get("/locations", async (c) => {
  const p = z
    .object({ q: z.string().trim().min(2).max(180) })
    .strict()
    .safeParse(c.req.query());
  if (!p.success)
    fail(
      400,
      "INVALID_LOCATION_QUERY",
      "Enter 2-180 characters to search for a place in India.",
    );
  const places = await indianPlaces(c.env, p.data.q);
  return c.json({
    data: places.map((place) => ({
      label: place.label,
      lat: place.lat,
      lon: place.lon,
    })),
  });
});
saferoute.post("/plan", async (c) =>
  c.json({
    data: await planJourney(c, await parseBody(c.req.raw, journeyInput)),
  }),
);
saferoute.post("/simulate", async (c) => {
  const b = await parseBody(
    c.req.raw,
    z.object({ input: journeyInput, failed_station_id: z.uuid() }).strict(),
  );
  return c.json({ data: await planJourney(c, b.input, b.failed_station_id) });
});
saferoute.get("/journeys", async (c) => {
  const p = z
    .object({ offset: z.coerce.number().int().min(0).max(10000).default(0) })
    .strict()
    .safeParse(c.req.query());
  if (!p.success) fail(400, "INVALID_QUERY", "Invalid journey pagination.");
  const { data, error } = await c
    .get("db")
    .from("journey_plans")
    .select("id,name,created_at,updated_at")
    .eq("user_id", c.get("user").id)
    .order("created_at", { ascending: false })
    .order("id")
    .range(p.data.offset, p.data.offset + 20);
  dbError(error);
  return c.json({
    data: {
      journeys: (data ?? []).slice(0, 20),
      next_offset: (data?.length ?? 0) > 20 ? p.data.offset + 20 : null,
    },
  });
});
saferoute.post("/journeys", async (c) => {
  const b = await parseBody(c.req.raw, saveJourney);
  const data = await saveCalculated(c, "journey_plans", b, async () => {
    const snapshot = checkJourneySnapshot(await planJourney(c, b.input));
    return {
      name: b.name,
      input: snapshot.input,
      snapshot,
      calculation_verified_at: new Date().toISOString(),
    };
  });
  return c.json({ data }, 201);
});

async function owned(c: Context<Env>) {
  const { data, error } = await c
    .get("db")
    .from("journey_plans")
    .select("*")
    .eq("id", id(c.req.param("id")!))
    .eq("user_id", c.get("user").id)
    .maybeSingle();
  dbError(error);
  if (!data) fail(404, "NOT_FOUND", "Saved journey not found.");
  return data;
}
saferoute.get("/journeys/:id", async (c) => {
  const row = await owned(c);
  requireVerifiedCalculation(row);
  return c.json({ data: row });
});
saferoute.patch("/journeys/:id", async (c) => {
  const row = await owned(c),
    b = await parseBody(c.req.raw, saveJourney);
  const storage = trustedStorage(c);
  const snapshot = checkJourneySnapshot(await planJourney(c, b.input));
  const { data, error } = await storage
    .from("journey_plans")
    .update({
      name: b.name,
      input: snapshot.input,
      snapshot,
      updated_at: new Date().toISOString(),
      calculation_verified_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", c.get("user").id)
    .select("id")
    .maybeSingle();
  dbError(error);
  if (!data) fail(404, "NOT_FOUND", "Saved journey no longer exists.");
  return c.json({ data: { id: data.id, snapshot } });
});
saferoute.post("/journeys/:id/recalculate", async (c) => {
  const row = await owned(c),
    p = journeyInput.safeParse(row.input);
  const storage = trustedStorage(c);
  if (!p.success)
    fail(
      400,
      "INVALID_SNAPSHOT",
      "Saved inputs are invalid. Create a new journey.",
    );
  const snapshot = checkJourneySnapshot(await planJourney(c, p.data));
  const { data, error } = await storage
    .from("journey_plans")
    .update({
      snapshot,
      input: snapshot.input,
      updated_at: new Date().toISOString(),
      calculation_verified_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", c.get("user").id)
    .select("id")
    .maybeSingle();
  dbError(error);
  if (!data) fail(404, "NOT_FOUND", "Saved journey no longer exists.");
  return c.json({ data: snapshot });
});
saferoute.delete("/journeys/:id", async (c) => {
  const row = await owned(c);
  const { error } = await c
    .get("db")
    .from("journey_plans")
    .delete()
    .eq("id", row.id)
    .eq("user_id", c.get("user").id);
  dbError(error);
  return c.json({ data: { id: row.id } });
});
