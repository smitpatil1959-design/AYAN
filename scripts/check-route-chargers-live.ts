import { readFile, writeFile } from "node:fs/promises";
import { RoutingProvider, routingConfig } from "../worker/routing-provider";
import { fetchOCM } from "../worker/providers/ocm";
import { routeCorridor } from "../src/features/saferoute/routeCorridor";
import { journeyInput } from "../shared/saferoute";
import type { Env } from "../worker/env";

// Bounded, read-only requests to configured routing and public licensed charging sources.
// No database requests, user sessions, private journey writes or printed credentials.
const settings: Record<string, string> = {};
for (const line of (await readFile(".dev.vars", "utf8")).split(/\r?\n/)) {
  const match = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (match) settings[match[1]] = match[2].replace(/^["']|["']$/g, "");
}
const env = settings as Env["Bindings"];
if (
  !["api.heigit.org", "api.openrouteservice.org"].includes(
    new URL(routingConfig(env).base).hostname,
  )
)
  throw new Error("Probe limited to authorized hosted routing origins.");
const checks: Record<string, unknown>[] = [];
try {
  if (!settings.OCM_API_KEY) throw new Error("CHARGING_SOURCE_NOT_CONFIGURED");
  const provider = new RoutingProvider(env);
  const starts = await provider.locations(
    "Makarpura Main Road, Vadodara, Gujarat, India",
  );
  const ends = await provider.locations("Delhi, India");
  if (!starts.length || !ends.length) throw new Error("PLACES_NOT_FOUND");
  const input = journeyInput.parse({
    start: starts[0],
    destination: ends[0],
    current_pct: 80,
    reserve_pct: 15,
    departure_at: new Date(Date.now() + 600000).toISOString(),
  });
  const edge = await provider.road(
    0,
    1,
    input.start,
    input.destination,
    "driving-car",
    input,
    "car",
    "fastest",
  );
  if (!edge) throw new Error("ROAD_NOT_FOUND");
  checks.push({
    stage: "real_road",
    status: "PASS",
    distance_m: edge.distance_m,
    geometry_points: edge.coordinates.length,
  });
  const scope = routeCorridor({ legs: [edge] });
  // Sample three route sections, not the whole provider inventory.
  const selected = [
    scope.samples[0],
    scope.samples[Math.floor(scope.samples.length / 2)],
    scope.samples.at(-1)!,
  ];
  for (const [index, p] of selected.entries()) {
    const rows = await fetchOCM(
      settings.OCM_API_KEY,
      p.lat,
      p.lon,
      50,
      fetch,
      "IN",
      undefined,
      undefined,
      1,
      20000,
    );
    const matches = scope.filter(
      rows.map((r) => ({
        id: `ocm:${r.provider_station_id}`,
        name: r.name,
        latitude: r.latitude,
        longitude: r.longitude,
      })),
    );
    checks.push({
      stage: `source_area_${index + 1}`,
      status: matches.length ? "PASS" : "NO_RECORDS",
      licensed_records: rows.length,
      corridor_matches: matches.length,
      examples: matches.slice(0, 3).map((p) => ({
        name: p.name,
        source_url:
          "https://openchargemap.org/site/poi/details/" + p.id.split(":")[1],
      })),
    });
  }
} catch (error) {
  let code = "PROBE_FAILED";
  try {
    code = JSON.parse((error as Error).message).code ?? code;
  } catch {
    if (/^[A-Z_]+$/.test((error as Error).message))
      code = (error as Error).message;
    else if ("code" in (error as object))
      code = String((error as { code: unknown }).code);
  }
  checks.push({ stage: "provider_probe", status: "FAIL", code });
}
const report = {
  checked_at: new Date().toISOString(),
  scope:
    "Read-only live road and three licensed charging-source areas. No browser, authenticated workflow, database writes, live availability or EV suitability verification.",
  checks,
};
await writeFile(
  "docs/route-chargers-live-2026-11-21.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
if (
  checks.some((c) => c.status === "FAIL") ||
  !checks.some((c) => Number(c.corridor_matches) > 0)
)
  process.exitCode = 1;
