import { Hono } from "hono";
import { saveCalculated } from "../calculated-save";
import type { Context } from "hono";
import { z } from "zod";
import { HTTPException } from "hono/http-exception";
import type { Env } from "../env";
import { fail } from "../errors";
import { parseBody } from "./account";
import {
  generateProof,
  shareProof,
  renameProof,
  buildProof,
} from "../../shared/journeyproof";
import { journeyInput } from "../../shared/saferoute";
import { planJourney } from "../saferoute-service";
import { stationById, authorizedVehicle } from "../station-service";
import type { Station } from "../../shared/stations";
import { requireVerifiedCalculation } from "../trusted-storage";

export const journeyproof = new Hono<Env>();
const fields =
  "id,name,journey_id,created_at,updated_at,summary,calculation_verified_at";
function identifier(value: string) {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success)
    fail(400, "INVALID_ID", "Invalid summary or share identifier.");
  return parsed.data;
}
function database(error: unknown) {
  if (error)
    fail(
      503,
      "JOURNEYPROOF_UNAVAILABLE",
      "JourneyProof storage is unavailable. Apply the current database migrations, including secure calculated storage, and try again.",
    );
}
async function owned(c: Context<Env>) {
  const { data, error } = await c
    .get("db")
    .from("journeyproof_summaries")
    .select(fields)
    .eq("id", identifier(c.req.param("id")!))
    .eq("user_id", c.get("user").id)
    .maybeSingle();
  database(error);
  if (!data) fail(404, "NOT_FOUND", "JourneyProof summary not found.");
  return data;
}
journeyproof.get("/proofs", async (c) => {
  const query = z
    .object({ offset: z.coerce.number().int().min(0).max(10000).default(0) })
    .strict()
    .safeParse(c.req.query());
  if (!query.success) fail(400, "INVALID_QUERY", "Invalid summary pagination.");
  const { data, error } = await c
    .get("db")
    .from("journeyproof_summaries")
    .select("id,name,journey_id,created_at,updated_at,calculation_verified_at")
    .eq("user_id", c.get("user").id)
    .order("created_at", { ascending: false })
    .order("id")
    .range(query.data.offset, query.data.offset + 20);
  database(error);
  return c.json({
    data: {
      proofs: (data ?? []).slice(0, 20),
      next_offset: (data?.length ?? 0) > 20 ? query.data.offset + 20 : null,
    },
  });
});
journeyproof.post("/proofs", async (c) => {
  const body = await parseBody(c.req.raw, generateProof);
  const data = await saveCalculated(
    c,
    "journeyproof_summaries",
    body,
    async () => {
      const { data: journey, error } = await c
        .get("db")
        .from("journey_plans")
        .select("id,input")
        .eq("id", body.journey_id)
        .eq("user_id", c.get("user").id)
        .maybeSingle();
      database(error);
      if (!journey)
        fail(404, "NOT_FOUND", "Your saved journey could not be found.");
      const input = journeyInput.safeParse(journey.input);
      if (!input.success)
        fail(
          400,
          "INVALID_SNAPSHOT",
          "This saved journey needs to be edited and replanned first.",
        );
      const result = await planJourney(c, input.data);
      const vehicle = await authorizedVehicle(
        c.get("db"),
        c.get("user").id,
        result.model.vehicle_id,
      );
      const route = result.routes.find((r) => r.strategy === body.route);
      if (!route)
        fail(
          400,
          "ROUTE_NOT_FOUND",
          "This alternative is no longer available. Replan your journey.",
        );
      const ids = [
        ...new Set([
          ...route.stops.map((s) => s.station_id),
          ...route.backups.flatMap((b) =>
            b.alternative_station_id ? [b.alternative_station_id] : [],
          ),
        ]),
      ];
      const evidence = new Map<string, Station>();
      // SafeRoute's bounded candidate graph also bounds these evidence reads.
      await Promise.all(
        ids.map(async (id) => {
          try {
            evidence.set(id, await stationById(c.get("db"), id));
          } catch (error) {
            if (
              !(error instanceof HTTPException) ||
              ![404, 503].includes(error.status)
            )
              throw error;
          }
        }),
      );
      const summary = buildProof(
        result,
        body.route,
        evidence,
        vehicle.paths,
        vehicle.category,
        Date.now(),
        {
          reviewed_at: vehicle.catalog_reviewed_at,
          updated_at: vehicle.garage_updated_at,
        },
      );
      if (new TextEncoder().encode(JSON.stringify(summary)).byteLength > 450000)
        fail(
          413,
          "PROOF_TOO_LARGE",
          "This journey summary exceeds the storage limit. Use a shorter journey.",
        );
      return {
        journey_id: journey.id,
        name: body.name,
        summary,
        calculation_verified_at: new Date().toISOString(),
      };
    },
    fields,
  );
  return c.json({ data }, 201);
});
journeyproof.get("/proofs/:id", async (c) => {
  const row = await owned(c);
  requireVerifiedCalculation(row);
  return c.json({ data: row });
});
journeyproof.get("/proofs/:id/export", async (c) => {
  const row = await owned(c);
  requireVerifiedCalculation(row);
  c.header(
    "Content-Disposition",
    'attachment; filename="ayan-journeyproof.json"',
  );
  return c.json({
    version: "ayan-private-export-1",
    name: row.name,
    summary: row.summary,
  });
});
journeyproof.patch("/proofs/:id", async (c) => {
  const row = await owned(c),
    body = await parseBody(c.req.raw, renameProof);
  const { data, error } = await c
    .get("db")
    .from("journeyproof_summaries")
    .update({ name: body.name, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("user_id", c.get("user").id)
    .select(fields)
    .maybeSingle();
  database(error);
  if (!data) fail(404, "NOT_FOUND", "Summary no longer exists.");
  return c.json({ data });
});
journeyproof.delete("/proofs/:id", async (c) => {
  const row = await owned(c);
  const { error } = await c
    .get("db")
    .from("journeyproof_summaries")
    .delete()
    .eq("id", row.id)
    .eq("user_id", c.get("user").id);
  database(error);
  return c.json({ data: { id: row.id } });
});
journeyproof.get("/proofs/:id/shares", async (c) => {
  const row = await owned(c);
  const { data, error } = await c
    .get("db")
    .from("journeyproof_shares")
    .select("id,recipient_id,created_at,expires_at")
    .eq("proof_id", row.id)
    .eq("owner_id", c.get("user").id)
    .order("created_at", { ascending: false })
    .limit(50);
  database(error);
  return c.json({ data: data ?? [] });
});
journeyproof.post("/proofs/:id/shares", async (c) => {
  const row = await owned(c),
    body = await parseBody(c.req.raw, shareProof);
  requireVerifiedCalculation(row);
  if (body.recipient_id === c.get("user").id)
    fail(
      400,
      "INVALID_RECIPIENT",
      "Choose the recipient's account ID, not your own.",
    );
  const created_at = new Date().toISOString(),
    expires_at = new Date(
      Date.parse(created_at) + body.days * 86400000,
    ).toISOString();
  const { data, error } = await c
    .get("db")
    .from("journeyproof_shares")
    .insert({
      proof_id: row.id,
      owner_id: c.get("user").id,
      recipient_id: body.recipient_id,
      created_at,
      expires_at,
    })
    .select("id,recipient_id,created_at,expires_at")
    .single();
  if (error && error.code === "23503")
    fail(
      400,
      "INVALID_RECIPIENT",
      "This share could not be created. Check the recipient's AYAN account ID.",
    );
  database(error);
  return c.json({ data }, 201);
});
journeyproof.delete("/proofs/:id/shares/:share", async (c) => {
  const row = await owned(c),
    share = identifier(c.req.param("share"));
  const { error } = await c
    .get("db")
    .from("journeyproof_shares")
    .delete()
    .eq("id", share)
    .eq("proof_id", row.id)
    .eq("owner_id", c.get("user").id);
  database(error);
  return c.json({ data: { id: share } });
});
journeyproof.get("/shared/:id", async (c) => {
  const { data, error } = await c
    .get("db")
    .rpc("received_journeyproof", { p_id: identifier(c.req.param("id")) });
  database(error);
  if (!data)
    fail(
      404,
      "SHARE_UNAVAILABLE",
      "This share is expired, revoked, or belongs to a different signed-in account.",
    );
  return c.json({ data });
});
