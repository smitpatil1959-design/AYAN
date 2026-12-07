import { readFile, writeFile } from "node:fs/promises";
import { RoutingProvider, routingConfig } from "../worker/routing-provider";
import { journeyInput } from "../shared/saferoute";
import type { Env } from "../worker/env";

// Explicit read-only provider verification. No account access or database writes.
const settings: Record<string, string> = {};
for (const line of (await readFile(".dev.vars", "utf8")).split(/\r?\n/)) {
  const match = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (match) settings[match[1]] = match[2].replace(/^["']|["']$/g, "");
}
const env = settings as Env["Bindings"];
const config = routingConfig(env);
if (
  !["api.heigit.org", "api.openrouteservice.org"].includes(
    new URL(config.base).hostname,
  )
)
  throw new Error(
    "This probe is limited to the authorized hosted ORS origins.",
  );
const provider = new RoutingProvider(env);
const checks: Record<string, unknown>[] = [];
try {
  const starts = await provider.locations(
    "Makarpura Main Road, Vadodara, Gujarat, India",
  );
  checks.push({
    stage: "start_place_lookup",
    status: starts.length ? "PASS" : "FAIL",
    matches: starts.length,
  });
  const destinations = await provider.locations("Mumbai, Maharashtra, India");
  checks.push({
    stage: "destination_place_lookup",
    status: destinations.length ? "PASS" : "FAIL",
    matches: destinations.length,
  });
  if (starts.length && destinations.length) {
    const input = journeyInput.parse({
      start: starts[0],
      destination: destinations[0],
      current_pct: 80,
      reserve_pct: 15,
      departure_at: new Date(Date.now() + 600000).toISOString(),
    });
    for (const preference of ["fastest", "shortest"] as const) {
      const edge = await provider.road(
        0,
        1,
        input.start,
        input.destination,
        "driving-car",
        input,
        "car",
        preference,
      );
      checks.push({
        stage: preference,
        status: edge ? "PASS" : "FAIL",
        distance_m: edge?.distance_m ?? null,
        duration_s: edge?.duration_s ?? null,
        geometry_points: edge?.coordinates.length ?? 0,
      });
    }
  }
} catch (error) {
  let code = "PROBE_FAILED";
  try {
    code = JSON.parse((error as Error).message).code ?? code;
  } catch {
    /* Do not print raw upstream errors or credentials. */
  }
  checks.push({ stage: "provider_verification", status: "FAIL", code });
}
const result = {
  checked_at: new Date().toISOString(),
  scope:
    "Actual RoutingProvider module; authorized place lookup and road requests for screenshot place names. No authenticated app, vehicle battery model, database writes or browser test.",
  checks,
};
await writeFile(
  "docs/routing-module-live-2026-11-21.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
if (!checks.length || checks.some((c) => c.status !== "PASS"))
  process.exitCode = 1;
