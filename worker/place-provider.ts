import { z } from "zod";
import type { Env } from "./env";
import type { IndianPlace } from "../shared/places";
import { normalizePlaceText } from "../shared/places";
import { fail } from "./errors";
const cache = new Map<string, { expires: number; places: IndianPlace[] }>();
const pending = new Map<string, Promise<IndianPlace[]>>();
const point = z.object({
  geometry: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([
      z.number().finite().min(-180).max(180),
      z.number().finite().min(-90).max(90),
    ]),
  }),
  properties: z.object({
    name: z.string().max(180).optional(),
    street: z.string().max(180).optional(),
    housenumber: z.string().max(40).optional(),
    city: z.string().max(180).optional(),
    osm_id: z.number().int().positive(),
    osm_type: z.enum(["N", "W", "R"]),
    countrycode: z.string(),
    state: z.string().optional(),
    county: z.string().optional(),
    district: z.string().optional(),
    suburb: z.string().max(180).optional(),
    neighbourhood: z.string().max(180).optional(),
    quarter: z.string().max(180).optional(),
    locality: z.string().max(180).optional(),
    osm_key: z.string().optional(),
    osm_value: z.string().optional(),
  }),
});
/** India-only place search, shared by explicit searches and debounced trip suggestions. */
export async function indianPlaces(
  env: Env["Bindings"],
  query: string,
): Promise<IndianPlace[]> {
  const key =
      (env.PLACE_SEARCH_BASE_URL || "https://photon.komoot.io") +
      ":" +
      normalizePlaceText(query),
    hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.places;
  const existing = pending.get(key);
  if (existing) return existing;
  if (pending.size >= 4)
    fail(
      429,
      "PLACE_SEARCH_BUSY",
      "City search is busy. Please try again shortly.",
    );
  const task = (async () => {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(key),
    );
    const hash = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const request = new Request("https://ayan-city-cache.invalid/v5/" + hash);
    const shared = typeof caches !== "undefined" ? caches.default : undefined;
    try {
      const stored = await shared?.match(request);
      if (stored) {
        const value = (await stored.json()) as {
          expires: number;
          places: IndianPlace[];
        };
        if (value.expires > Date.now() && Array.isArray(value.places)) {
          cache.set(key, value);
          if (cache.size > 256) cache.delete(cache.keys().next().value!);
          return value.places;
        }
      }
    } catch {
      /* A storage-cache failure must not block a user search. */
    }
    const quota = await env.API_RATE_LIMITER.limit({
      key: "shared-city-geocoding",
    });
    if (!quota.success)
      fail(
        429,
        "PLACE_SEARCH_BUSY",
        "Please wait a moment before searching another city.",
      );
    let base: URL;
    try {
      base = new URL(env.PLACE_SEARCH_BASE_URL || "https://photon.komoot.io");
      if (
        base.protocol !== "https:" ||
        base.username ||
        base.password ||
        base.search ||
        base.hash
      )
        throw new Error();
    } catch {
      fail(
        503,
        "PLACE_SEARCH_UNAVAILABLE",
        "City search is temporarily unavailable. Please try again.",
      );
    }
    const url = new URL(base.toString().replace(/\/$/, "") + "/api/");
    url.search = new URLSearchParams({
      q: query,
      limit: "40",
      lang: "en",
      bbox: "68,6,98,38",
      countrycode: "IN",
    }).toString();
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "AYAN/0.1 (user-submitted India EV place search)",
        },
        signal: AbortSignal.timeout(10000),
        redirect: "manual",
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error();
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error();
      let size = 0;
      const chunks: Uint8Array[] = [];
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 200000) throw new Error();
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const parsed = z
        .object({ features: z.array(z.unknown()).max(40) })
        .parse(JSON.parse(new TextDecoder().decode(bytes)));
      const places = parsed.features.flatMap((feature) => {
        const result = point.safeParse(feature);
        if (
          !result.success ||
          result.data.properties.countrycode.toUpperCase() !== "IN"
        )
          return [];
        const { geometry, properties: p } = result.data;
        // Administrative polygons resolve to centroids, which are often far
        // from a drivable road. Keep neighbourhoods and named facilities while
        // excluding state, district and other broad administrative regions.
        if (
          p.osm_key === "boundary" ||
          (p.osm_key === "place" &&
            [
              "state",
              "province",
              "district",
              "county",
              "region",
              "city_district",
            ].includes(p.osm_value ?? ""))
        )
          return [];
        const street = [p.housenumber, p.street].filter(Boolean).join(" ");
        const name = p.name?.trim() || street.trim();
        if (!name) return [];
        const parts = [
          name,
          street,
          p.neighbourhood,
          p.quarter,
          p.suburb,
          p.locality,
          p.city,
          p.district,
          p.county,
          p.state,
          "India",
        ];
        const seen = new Set<string>();
        const uniqueParts = parts.filter((part): part is string => {
          if (!part?.trim()) return false;
          const normalized = normalizePlaceText(part);
          if (seen.has(normalized)) return false;
          seen.add(normalized);
          return true;
        });
        // Keep genuine long-named results while respecting saved-journey limits.
        // Omit optional context that cannot fit, rather than discarding the place.
        let label = "";
        for (const part of uniqueParts) {
          const candidate = label ? `${label}, ${part.trim()}` : part.trim();
          if (candidate.length <= 180) label = candidate;
        }
        return [
          {
            place: {
              id: `${p.osm_type}:${p.osm_id}`,
              name,
              label,
              state: p.state ?? "",
              district: p.county ?? p.district ?? "",
              lon: geometry.coordinates[0],
              lat: geometry.coordinates[1],
            },
            rank:
              (normalizePlaceText(name) === normalizePlaceText(query)
                ? -3
                : 0) +
              (p.osm_key === "place" &&
              [
                "neighbourhood",
                "neighborhood",
                "quarter",
                "suburb",
                "hamlet",
                "village",
                "isolated_dwelling",
              ].includes(p.osm_value ?? "")
                ? -4
                : ["amenity", "shop", "tourism", "leisure", "office"].includes(
                      p.osm_key ?? "",
                    )
                  ? -2
                  : p.osm_key === "place" &&
                      ["city", "town"].includes(p.osm_value ?? "")
                    ? 3
                    : 0),
          },
        ];
      });
      const unique = [
        ...new Map(
          places
            .sort((a, b) => a.rank - b.rank)
            .map((p) => [p.place.id, p.place]),
        ).values(),
      ];
      cache.set(key, { expires: Date.now() + 86400000, places: unique });
      try {
        await shared?.put(
          request,
          Response.json(
            { expires: Date.now() + 86400000, places: unique },
            { headers: { "Cache-Control": "public,max-age=86400" } },
          ),
        );
      } catch {
        /* In-memory cache remains usable. */
      }
      if (cache.size > 256) cache.delete(cache.keys().next().value!);
      return unique;
    } catch {
      fail(
        503,
        "PLACE_SEARCH_UNAVAILABLE",
        "City search is temporarily unavailable. Please try again.",
      );
    }
  })();
  pending.set(key, task);
  try {
    return await task;
  } finally {
    pending.delete(key);
  }
}
