import { Hono } from "hono";
import { createClient } from "@supabase/supabase-js";
import { boundedFetch } from "../bounded-fetch";
import { z } from "zod";
import type { Env } from "../env";
import { fail } from "../errors";
import { parseBody } from "./account";
import { authenticate } from "../middleware/auth";
import { stationQuery, readiness } from "../../shared/stations";
import { isCountryMap } from "../../shared/station-map";
import { interfaces } from "../../shared/ev/knowledge";
import { ensureStationCoverage } from "../station-coverage";
import { indianPlaces } from "../place-provider";
import { nationalCoveragePage } from "../national-coverage";
import { networkCoverage } from "../network-coverage";
import { stationSourceDetails } from "../station-source";
import { refreshVdyut } from "../vdyut-service";
import type { Context } from "hono";
import {
  authorizedVehicle,
  discover,
  stationById,
  decorateFavorites,
} from "../station-service";
const uuid = (value: string) => {
  const p = z.uuid().safeParse(value);
  if (!p.success) fail(400, "INVALID_ID", "Use a valid station ID.");
  return p.data;
};
const pagination = z
  .object({
    offset: z.coerce.number().int().min(0).max(10000).default(0),
    limit: z.coerce.number().int().min(1).max(50).default(25),
  })
  .strict();
async function currentStation(c: Context<Env>, id: string) {
  const station = await stationById(c.get("db"), id);
  if (!station.operator_feed) return station;
  await refreshVdyut(c.env);
  return stationById(c.get("db"), id);
}
export const stations = new Hono<Env>();
stations.use("*", async (c, next) => {
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_PUBLISHABLE_KEY)
    fail(
      503,
      "NOT_CONFIGURED",
      "Charging discovery is awaiting configuration.",
    );
  if (c.req.header("Authorization")) return authenticate(c, next);
  c.set(
    "db",
    createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY, {
      global: { fetch: boundedFetch(c.req.raw.signal) },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  );
  await next();
});
stations.get("/filters", async (c) => {
  const now = Date.now();
  const observations = await c
    .get("db")
    .from("evse_connectors")
    .select("id,station_evses!inner(charging_stations!inner(archived_at))")
    .eq("live_authorized", true)
    .eq("station_evses.logical_aggregate", false)
    .eq("status_ttl_seconds", 120)
    .is("retired_at", null)
    .is("station_evses.charging_stations.archived_at", null)
    .in("status", ["AVAILABLE", "UNAVAILABLE"])
    .gt("observed_at", new Date(now - 120000).toISOString())
    .lte("observed_at", new Date(now).toISOString())
    .limit(1);
  return c.json({
    data: {
      modes: ["AC", "DC", "SWAP"],
      access: ["public", "restricted", "unknown"],
      status: ["AVAILABLE", "UNAVAILABLE", "UNKNOWN", "STALE"],
      interfaces: interfaces.map(([id, label]) => ({ id, label })),
      provider_configured: Boolean(c.env.OCM_API_KEY),
      operator_feed_configured: c.env.VDYUT_FEED_ENABLED === "true",
      live_available: !observations.error && !!observations.data?.length,
      status_note:
        "Only timestamped, authorized operating observations qualify as recent availability.",
    },
  });
});
stations.get("/places", async (c) => {
  const parsed = z
    .object({
      q: z
        .string()
        .trim()
        .min(3)
        .max(80)
        .regex(/^[\p{L}\p{M}\p{N}\s.,'()_-]+$/u),
    })
    .strict()
    .safeParse(c.req.query());
  if (!parsed.success)
    fail(
      400,
      "INVALID_CITY",
      "Enter a city or town name with at least three characters.",
    );
  return c.json({
    data: await indianPlaces(c.env, parsed.data.q),
    attribution: "Place search: Photon / OpenStreetMap contributors (ODbL).",
  });
});
stations.get("/operators", async (c) => {
  const { data, error } = await c
    .get("db")
    .from("charging_operators")
    .select("id,name")
    .order("name")
    .limit(200);
  if (error)
    fail(
      503,
      "DISCOVERY_NOT_READY",
      "Operator information could not be loaded.",
    );
  return c.json({ data: data ?? [] });
});
// Compact markers have independent cursors: map coverage never depends on list pages.
stations.get("/map", async (c) => {
  const { pagination: mode, after_id: after, ...search } = c.req.query();
  const cursor = z
    .object({
      pagination: z.literal("cursor").optional(),
      after_id: z.uuid().optional(),
    })
    .safeParse({ pagination: mode, after_id: after });
  const parsed = stationQuery.safeParse(search);
  if (!cursor.success || (after && !mode) || (mode && "offset" in search))
    fail(400, "INVALID_CURSOR", "Use a valid map continuation.");
  if (!parsed.success)
    fail(400, "INVALID_QUERY", "Check the map search and filters.");
  const q = parsed.data;
  const plainCountry = isCountryMap(q);
  if (mode && !plainCountry)
    fail(
      400,
      "INVALID_CURSOR_SCOPE",
      "Use an area or filtered map search without a country cursor.",
    );
  if (plainCountry) {
    // The initial country map needs only pins, not connector documents/assessments.
    // Stay below PostgREST's default 1,000-row cap and use one sentinel row.
    const size = mode ? 900 : Math.min(900, 10000 - q.offset);
    if (size <= 0)
      return c.json({
        data: {
          stations: [],
          pagination: { next_offset: null, scan_limited: true },
        },
      });
    let request = c
      .get("db")
      .from("charging_stations")
      .select("id,name,latitude,longitude")
      .eq("country_code", q.country)
      .is("archived_at", null)
      .order("id");
    if (mode) {
      if (after) request = request.gt("id", after);
      request = request.limit(size + 1);
    } else request = request.range(q.offset, q.offset + size);
    const rows = await request;
    if (rows.error)
      fail(503, "DISCOVERY_NOT_READY", "Map locations could not be loaded.");
    const values = rows.data ?? [],
      more = values.length > size;
    return c.json({
      data: {
        stations: values.slice(0, size),
        pagination: {
          next_offset:
            !mode && more && q.offset + size < 10000 ? q.offset + size : null,
          ...(mode ? { next_cursor: more ? values[size - 1].id : null } : {}),
          scan_limited: !mode && more && q.offset + size >= 10000,
        },
      },
    });
  }
  const page = await discover(
    c.get("db"),
    { ...parsed.data, limit: 200 },
    c.get("user")?.id,
  );
  return c.json({
    data: {
      stations: page.stations.map(({ id, name, latitude, longitude }) => ({
        id,
        name,
        latitude,
        longitude,
      })),
      pagination: page.pagination,
    },
  });
});
stations.get("/coverage", async (c) =>
  c.json({ data: await networkCoverage(c.get("db")) }),
);
stations.post("/coverage/india", async (c) => {
  const body = await parseBody(
    c.req.raw,
    z
      .object({
        after: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
      })
      .strict(),
  );
  return c.json({ data: await nationalCoveragePage(c.env, body.after) });
});
for (const route of ["/", "/nearby"]) {
  stations.get(route, async (c) => {
    const p = stationQuery.safeParse(c.req.query());
    if (!p.success)
      fail(
        400,
        "INVALID_QUERY",
        "Check your search, filters and geographic bounds.",
      );
    if (c.req.path.endsWith("/nearby") && p.data.lat === undefined)
      fail(
        400,
        "INVALID_QUERY",
        "Nearby search requires latitude and longitude.",
      );
    // Validate private filters/ownership before any public source refresh.
    let result = await discover(c.get("db"), p.data, c.get("user")?.id);
    const [source, operatorFeed] = await Promise.all([
      ensureStationCoverage(c.env, p.data),
      p.data.country === "IN" && p.data.offset === 0
        ? refreshVdyut(c.env)
        : undefined,
    ]);
    if (
      (source?.state === "updated" && (source.imported ?? 0) > 0) ||
      operatorFeed?.state === "updated"
    )
      result = await discover(c.get("db"), p.data, c.get("user")?.id);
    c.header("Cache-Control", "no-store"); // Searches may contain a private EV or device location.
    return c.json({
      data: {
        ...result,
        ...(source ? { coverage: source } : {}),
        ...(operatorFeed ? { operator_feed: operatorFeed } : {}),
      },
      coverage:
        "Imported source records only. POI information does not establish live availability.",
    });
  });
}
stations.get("/:id/connectors", async (c) =>
  c.json({
    data: (await currentStation(c, uuid(c.req.param("id")))).connectors,
  }),
);
stations.get("/:id/readiness", async (c) => {
  const p = z
    .object({
      vehicle_id: z.uuid().optional(),
      at: z.iso.datetime({ offset: true }).optional(),
    })
    .strict()
    .safeParse(c.req.query());
  if (!p.success)
    fail(400, "INVALID_QUERY", "Choose a valid vehicle and assessment time.");
  if (p.data.vehicle_id && !c.get("user"))
    fail(401, "UNAUTHORIZED", "Sign in to assess your private vehicle.");
  const s = await currentStation(c, uuid(c.req.param("id")));
  const v = p.data.vehicle_id
    ? await authorizedVehicle(c.get("db"), c.get("user").id, p.data.vehicle_id)
    : null;
  return c.json({
    data: readiness(
      v?.paths ?? [],
      s,
      p.data.at ? Date.parse(p.data.at) : Date.now(),
      v?.category,
    ),
  });
});
stations.post("/:id/compatibility", async (c) => {
  if (!c.get("user"))
    fail(401, "UNAUTHORIZED", "Sign in to assess your saved vehicle.");
  const b = await parseBody(
    c.req.raw,
    z.object({ vehicle_id: z.uuid() }).strict(),
  );
  const v = await authorizedVehicle(
    c.get("db"),
    c.get("user").id,
    b.vehicle_id,
  );
  const s = await currentStation(c, uuid(c.req.param("id")));
  return c.json({ data: readiness(v.paths, s, Date.now(), v.category) });
});
stations.get("/:id/source", async (c) =>
  c.json({
    data: await stationSourceDetails(
      c.env,
      await currentStation(c, uuid(c.req.param("id"))),
    ),
  }),
);
stations.get("/:id", async (c) =>
  c.json({
    data: (
      await decorateFavorites(
        c.get("db"),
        [await currentStation(c, uuid(c.req.param("id")))],
        c.get("user")?.id,
      )
    )[0],
  }),
);
export const favorites = new Hono<Env>();
favorites.get("/", async (c) => {
  const p = pagination.safeParse(c.req.query());
  if (!p.success) fail(400, "INVALID_QUERY", "Invalid favorite pagination.");
  const { data, error } = await c
    .get("db")
    .from("user_favorite_stations")
    .select("station_id,created_at")
    .eq("user_id", c.get("user").id)
    .order("created_at", { ascending: false })
    .order("station_id")
    .range(p.data.offset, p.data.offset + p.data.limit);
  if (error)
    fail(503, "DISCOVERY_NOT_READY", "Saved locations could not be loaded.");
  const rows = data ?? [],
    more = rows.length > p.data.limit;
  return c.json({
    data: {
      favorites: rows.slice(0, p.data.limit),
      next_offset: more ? p.data.offset + p.data.limit : null,
    },
  });
});
favorites.post("/", async (c) => {
  const b = await parseBody(
    c.req.raw,
    z.object({ station_id: z.uuid() }).strict(),
  );
  await stationById(c.get("db"), b.station_id);
  const { error } = await c
    .get("db")
    .from("user_favorite_stations")
    .upsert(
      { user_id: c.get("user").id, station_id: b.station_id },
      { onConflict: "user_id,station_id", ignoreDuplicates: true },
    );
  if (error)
    fail(
      503,
      "SAVE_FAILED",
      "This location could not be saved. Please try again.",
    );
  return c.json({ data: b }, 201);
});
favorites.delete("/:id", async (c) => {
  const id = uuid(c.req.param("id"));
  const { error } = await c
    .get("db")
    .from("user_favorite_stations")
    .delete()
    .eq("user_id", c.get("user").id)
    .eq("station_id", id);
  if (error) fail(503, "SAVE_FAILED", "This favorite could not be removed.");
  return c.json({ data: { station_id: id } });
});
// Backwards compatible Phase 03 route, with the same validated owner lookup.
favorites.post("/:id/readiness", async (c) => {
  const b = await parseBody(
    c.req.raw,
    z.object({ vehicle_id: z.uuid() }).strict(),
  );
  const v = await authorizedVehicle(
    c.get("db"),
    c.get("user").id,
    b.vehicle_id,
  );
  const s = await stationById(c.get("db"), uuid(c.req.param("id")));
  return c.json({ data: readiness(v.paths, s, Date.now(), v.category) });
});
