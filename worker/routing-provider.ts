import { z } from "zod";
import type { Env } from "./env";
import { fail } from "./errors";
import { HTTPException } from "hono/http-exception";
import { geographicKm } from "../shared/saferoute";
import type {
  JourneyInput,
  JourneyPoint,
  RouteProfile,
  RoadEdge,
} from "../shared/saferoute";

const positions = z.tuple([
  z.number().finite().min(-180).max(180),
  z.number().finite().min(-90).max(90),
]);
const routeInstructionSchema = z.object({
  distance: z.number().finite().nonnegative().max(7000000),
  duration: z.number().finite().nonnegative().max(4000000),
  instruction: z.string().trim().min(1).max(300),
  name: z.string().max(180).nullish(),
  type: z.number().int().min(0).max(100),
  way_points: z.tuple([
    z.number().int().min(0).max(49999),
    z.number().int().min(0).max(49999),
  ]),
});
const responseSchema = z.object({
  features: z
    .array(
      z.object({
        geometry: z.object({
          type: z.literal("LineString"),
          coordinates: z.array(positions).min(2).max(50000),
        }),
        properties: z.object({
          summary: z.object({
            distance: z.number().finite().positive().max(7000000),
            duration: z.number().finite().positive().max(4000000),
          }),
          segments: z
            .array(
              z.object({
                steps: z.array(routeInstructionSchema).max(5000),
              }),
            )
            .max(16)
            .optional(),
          warnings: z.array(z.unknown()).optional(),
        }),
      }),
    )
    .min(1)
    .max(3),
});
const cache = new Map<string, { expires: number; value: RoadEdge | null }>();
const inFlight = new Map<string, Promise<RoadEdge | null>>();
export function routingConfig(env: Env["Bindings"]) {
  if (env.ORS_USE_AUTHORIZED !== "true")
    fail(
      503,
      "ROUTING_NOT_CONFIGURED",
      "SafeRoute needs an authorized openrouteservice configuration. Set ORS_USE_AUTHORIZED=true only after reviewing your provider terms, and configure a server-side ORS_API_KEY or an authorized self-hosted ORS_BASE_URL.",
    );
  let url: URL;
  try {
    url = new URL(
      env.ORS_BASE_URL || "https://api.heigit.org/openrouteservice",
    );
  } catch {
    fail(503, "ROUTING_NOT_CONFIGURED", "Invalid routing provider base URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    fail(
      503,
      "ROUTING_NOT_CONFIGURED",
      "Use an HTTPS routing base URL without credentials, query or fragment.",
    );
  if (url.hostname === "api.heigit.org" && url.pathname === "/")
    url.pathname = "/openrouteservice";
  if (
    ["api.heigit.org", "api.openrouteservice.org"].includes(url.hostname) &&
    !env.ORS_API_KEY
  )
    fail(
      503,
      "ROUTING_NOT_CONFIGURED",
      "Configure ORS_API_KEY as a server-side secret. No routing key is exposed to the browser.",
    );
  return { base: url.toString().replace(/\/$/, ""), key: env.ORS_API_KEY };
}
async function limitedJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader)
    fail(
      503,
      "ROUTING_RESPONSE_INVALID",
      "Routing provider returned an empty response.",
    );
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2000000) {
        await reader.cancel();
        fail(
          503,
          "ROUTING_RESPONSE_LIMIT",
          "Routing response exceeded the supported size. Use a shorter journey.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    fail(
      503,
      "ROUTING_RESPONSE_INVALID",
      "Routing provider returned invalid JSON.",
    );
  }
}
export class RoutingProvider {
  private count = 0;
  private geometryPoints = 0;
  private config: ReturnType<typeof routingConfig>;
  constructor(
    env: Env["Bindings"],
    private signal?: AbortSignal,
  ) {
    this.config = routingConfig(env);
  }
  private result(value: RoadEdge | null, from: number, to: number) {
    this.geometryPoints += value?.coordinates.length ?? 0;
    if (this.geometryPoints > 150000)
      fail(
        503,
        "ROUTING_GEOMETRY_BUDGET",
        "This journey has too much detailed road geometry to evaluate within the Worker budget. Try shorter endpoints.",
      );
    return value ? { ...value, from, to } : null;
  }
  private async request(path: string, body?: unknown, base = this.config.base) {
    if (this.signal?.aborted)
      fail(
        503,
        "JOURNEY_INTERRUPTED",
        "Journey calculation was cancelled or exceeded its time budget. Try again.",
      );
    if (++this.count > 24)
      fail(
        503,
        "ROUTING_BUDGET",
        "The routing request budget was reached. Try a shorter journey.",
      );
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 12000);
    try {
      let response: Response;
      try {
        response = await fetch(base + path, {
          method: body ? "POST" : "GET",
          headers: {
            Accept: path.split("?")[0].endsWith("/geojson")
              ? "application/geo+json"
              : "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(this.config.key ? { Authorization: this.config.key } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          redirect: "manual",
          signal: this.signal
            ? AbortSignal.any([controller.signal, this.signal])
            : controller.signal,
        });
      } catch {
        fail(
          503,
          "ROUTING_UNAVAILABLE",
          "The routing provider timed out or could not be reached. No substitute route was generated.",
        );
      }
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        fail(
          503,
          "ROUTING_REDIRECT",
          "Routing redirects are rejected to protect provider credentials. Check ORS_BASE_URL.",
        );
      }
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel();
        fail(
          503,
          "ROUTING_AUTHORIZATION",
          "The routing provider rejected this configuration. Check authorization and account terms.",
        );
      }
      if (response.status === 429) {
        await response.body?.cancel();
        fail(
          429,
          "ROUTING_RATE_LIMIT",
          "The routing provider quota was reached. Wait before planning again.",
        );
      }
      if (response.status === 406 || response.status === 415) {
        await response.body?.cancel();
        fail(
          503,
          "ROUTING_FORMAT_REJECTED",
          "The road service rejected the request format. Please try again later; changing your places will not fix this service error.",
        );
      }
      if (response.status >= 500) {
        await response.body?.cancel();
        fail(
          503,
          "ROUTING_UNAVAILABLE",
          "The routing provider is temporarily unavailable.",
        );
      }
      if (
        response.status === 404 &&
        !response.headers.get("content-type")?.includes("json")
      ) {
        await response.body?.cancel();
        fail(
          503,
          "ROUTING_ENDPOINT_UNAVAILABLE",
          "The configured routing service endpoint is unavailable. The administrator must check provider access and the service URL. No substitute route was generated.",
        );
      }
      const json = await limitedJson(response);
      if (!response.ok) {
        // ORS 2009: no route; 2010: an endpoint could not be snapped to a road.
        const error = z
          .object({ error: z.object({ code: z.number() }) })
          .safeParse(json);
        if (error.success && error.data.error.code === 2010)
          fail(
            400,
            "ROUTING_ENDPOINT_UNSNAPPABLE",
            "The road service could not connect one of these places to a road. Choose a specific city, address or road-accessible place instead of a broad region.",
          );
        if (error.success && error.data.error.code === 2009)
          return null;
        if (
          error.success &&
          [2000, 2001, 2002, 2007, 2012, 2018].includes(error.data.error.code)
        )
          fail(
            503,
            "ROUTING_FORMAT_REJECTED",
            "The road service rejected the request format or an unsupported option. Please try again later.",
          );
        if (error.success && error.data.error.code === 2004)
          fail(
            400,
            "ROUTING_LIMIT_EXCEEDED",
            "This journey exceeds the road service's limits for these options. Try a shorter journey or review optional route restrictions.",
          );
        if (response.status === 404)
          fail(
            503,
            "ROUTING_ENDPOINT_UNAVAILABLE",
            "The configured routing service endpoint is unavailable. Check provider service access and the configured URL.",
          );
        fail(
          400,
          "ROUTING_REQUEST_REJECTED",
          "The routing provider cannot process these locations or vehicle restrictions. Check the inputs or use a shorter journey.",
        );
      }
      return json;
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      fail(
        503,
        "ROUTING_UNAVAILABLE",
        "The routing response could not be read. No substitute route was generated.",
      );
    } finally {
      clearTimeout(timer);
    }
  }
  async road(
    from: number,
    to: number,
    a: JourneyPoint,
    b: JourneyPoint,
    profile: RouteProfile,
    input: JourneyInput,
    vehicleType: string,
    preference: "fastest" | "shortest" = "fastest",
  ): Promise<RoadEdge | null> {
    if (this.signal?.aborted)
      fail(
        503,
        "JOURNEY_INTERRUPTED",
        "Journey calculation was cancelled or exceeded its time budget. Try again.",
      );
    const avoid =
      input.avoid_highways ||
      (profile === "driving-car" && vehicleType === "limited")
        ? ["highways"]
        : [];
    const body = {
      coordinates: [
        [a.lon, a.lat],
        [b.lon, b.lat],
      ],
      preference,
      radiuses: [350, 350],
      instructions: true,
      language: "en",
      options: {
        ...(avoid.length ? { avoid_features: avoid } : {}),
        ...(profile === "driving-hgv"
          ? {
              vehicle_type: vehicleType,
              profile_params: { restrictions: input.heavy },
            }
          : {}),
      },
    };
    // Credential fingerprint isolates caches across provider accounts without storing/logging keys in cache identifiers.
    const material = JSON.stringify([this.config, profile, body]);
    const hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(material),
        ),
      ),
    )
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
    const found = cache.get(hash);
    if (found && found.expires > Date.now())
      return this.result(found.value, from, to);
    // One caller cancelling must not cancel an unrelated user's in-flight route.
    // Completed roads remain cached; cancellable requests keep their own transport.
    const ongoing = this.signal ? undefined : inFlight.get(hash);
    if (ongoing) {
      const value = await ongoing;
      return this.result(value, from, to);
    }
    const promise = (async () => {
      const raw = await this.request(`/v2/directions/${profile}/geojson`, body);
      if (raw === null) return null;
      const parsed = responseSchema.safeParse(raw);
      if (!parsed.success)
        fail(
          503,
          "ROUTING_RESPONSE_INVALID",
          "The provider did not return a valid road route.",
        );
      const route = parsed.data.features[0],
        coords = route.geometry.coordinates;
      const steps = (route.properties.segments ?? []).flatMap((segment) =>
        segment.steps.flatMap((step) => {
          const [start, end] = step.way_points;
          if (start >= coords.length || end >= coords.length || end < start)
            return [];
          return [
            {
              instruction: step.instruction,
              name: step.name ?? "",
              distance_m: step.distance,
              duration_s: step.duration,
              type: step.type,
              way_points: [start, end] as [number, number],
            },
          ];
        }),
      );
      const snap = (p: [number, number], expected: JourneyPoint) =>
        geographicKm(
          { label: "Road endpoint", lon: p[0], lat: p[1] },
          expected,
        );
      if (snap(coords[0], a) > 0.5 || snap(coords[coords.length - 1], b) > 0.5)
        fail(
          503,
          "ROUTING_ENDPOINT_MISMATCH",
          "The road route does not reach the requested endpoints.",
        );
      return {
        from,
        to,
        distance_m: route.properties.summary.distance,
        duration_s: route.properties.summary.duration,
        coordinates: coords,
        ...(steps.length ? { steps } : {}),
        fetched_at: new Date().toISOString(),
        warnings: route.properties.warnings?.length
          ? [
              "The routing provider returned route restrictions or warnings. Check road access before travel.",
            ]
          : [],
      } satisfies RoadEdge;
    })();
    if (!this.signal) inFlight.set(hash, promise);
    try {
      const value = await promise;
      const points = value?.coordinates.length ?? 0;
      while (
        cache.size &&
        (cache.size >= 128 ||
          [...cache.values()].reduce(
            (n, v) => n + (v.value?.coordinates.length ?? 0),
            0,
          ) +
            points >
            100000)
      )
        cache.delete(cache.keys().next().value!);
      cache.set(hash, { value, expires: Date.now() + 900000 });
      return this.result(value, from, to);
    } finally {
      if (inFlight.get(hash) === promise) inFlight.delete(hash);
    }
  }
  async locations(query: string) {
    const hosted = new URL(this.config.base).hostname === "api.heigit.org";
    const raw = await this.request(
      `${hosted ? "/pelias/v1" : "/geocode"}/search?text=${encodeURIComponent(query)}&size=5`,
      undefined,
      hosted ? "https://api.heigit.org" : this.config.base,
    );
    const parsed = z
      .object({
        features: z
          .array(
            z.object({
              geometry: z.object({ coordinates: positions }),
              properties: z.object({ label: z.string().max(180) }),
            }),
          )
          .max(5),
      })
      .safeParse(raw);
    if (!parsed.success)
      fail(
        503,
        "GEOCODING_UNAVAILABLE",
        "Address search is unavailable on this provider. Enter exact longitude and latitude instead.",
      );
    return parsed.data.features.map((f) => ({
      label: f.properties.label,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    }));
  }
}
