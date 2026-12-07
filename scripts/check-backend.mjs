import { readFile, writeFile } from "node:fs/promises";

// Read-only live diagnostics. Never print keys, provider bodies or account records.
const vars = {};
for (const name of [".env.local", ".dev.vars"]) {
  try {
    for (const line of (await readFile(name, "utf8")).split(/\r?\n/)) {
      const m = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    /* Missing configuration is reported, not filled with demo values. */
  }
}
const checks = [];
const add = (area, status, detail) => checks.push({ area, status, detail });
async function probe(url, options = {}) {
  try {
    const response = await fetch(url, {
      ...options,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    let body;
    try {
      body = await response.json();
    } catch {
      /* HTTP status still useful. */
    }
    return {
      status: response.status,
      body,
      range: response.headers.get("content-range"),
    };
  } catch {
    return { status: 0 };
  }
}
add(
  "Secure calculated storage credential",
  vars.SUPABASE_SERVICE_ROLE_KEY ? "UNVERIFIED" : "BLOCKED",
  vars.SUPABASE_SERVICE_ROLE_KEY
    ? "Server secret present; successful authenticated save still required."
    : "Set SUPABASE_SERVICE_ROLE_KEY in Worker secrets only.",
);
const base = "http://127.0.0.1:8788";
const health = await probe(base + "/api/health");
add("Running development Worker", health.status === 200 ? "PASS" : "BLOCKED", {
  http_status: health.status,
});
for (const path of [
  "/profile",
  "/ev/garage",
  "/favorites/stations",
  "/truecost/comparisons",
  "/saferoute/journeys",
  "/journeyproof/proofs",
  "/admin/readiness",
]) {
  const result = await probe(base + "/api" + path);
  add("Anonymous boundary " + path, result.status === 401 ? "PASS" : "FAIL", {
    http_status: result.status,
  });
}
let project;
try {
  const u = new URL(vars.SUPABASE_URL);
  if (
    u.protocol === "https:" &&
    u.hostname.endsWith(".supabase.co") &&
    !u.username &&
    !u.password
  )
    project = u.origin;
} catch {}
if (project && vars.SUPABASE_PUBLISHABLE_KEY) {
  const headers = {
    apikey: vars.SUPABASE_PUBLISHABLE_KEY,
    Prefer: "count=exact",
  };
  const auth = await probe(project + "/auth/v1/settings", { headers });
  add(
    "Google OAuth",
    auth.status === 200
      ? auth.body?.external?.google
        ? "UNVERIFIED"
        : "BLOCKED"
      : "UNVERIFIED",
    auth.status === 200
      ? { enabled: auth.body?.external?.google === true }
      : { http_status: auth.status },
  );
  for (const table of [
    "ev_manufacturers",
    "ev_models",
    "ev_variants",
    "ev_charging_capabilities",
    "charging_stations",
    "evse_connectors",
  ]) {
    const r = await probe(`${project}/rest/v1/${table}?select=id&limit=0`, {
      headers,
    });
    const total = r.range?.split("/")[1],
      count = total && total !== "*" ? Number(total) : null;
    add(
      "Public dataset " + table,
      r.status === 200 && count !== null
        ? count > 0
          ? "PASS"
          : "BLOCKED"
        : "UNVERIFIED",
      {
        http_status: r.status,
        visible_count: count,
        scope:
          "Public row count only; source quality and freshness require separate review.",
      },
    );
  }
  for (const table of [
    "charging_comparisons",
    "journey_plans",
    "journeyproof_summaries",
  ]) {
    const r = await probe(
      `${project}/rest/v1/${table}?select=calculation_verified_at&limit=0`,
      { headers },
    );
    add("Hosted migration " + table, "UNVERIFIED", {
      http_status: r.status,
      reason:
        "Anonymous denial is expected. Use the administrator readiness endpoint or hosted SQL inventory to verify the new column and grants.",
    });
  }
} else
  add(
    "Supabase configuration",
    "BLOCKED",
    "Configure the intended Supabase project URL and publishable key.",
  );
if (vars.OCM_API_KEY) {
  const r = await probe(
    "https://api.openchargemap.io/v3/poi/?output=json&countrycode=IN&maxresults=1&compact=true&opendata=true",
    {
      headers: {
        "X-API-Key": vars.OCM_API_KEY,
        "User-Agent": "AYAN-ChargeReady/1.0",
        Accept: "application/json",
      },
    },
  );
  add("Open Charge Map", r.status === 200 ? "PASS" : "BLOCKED", {
    http_status: r.status,
  });
} else
  add("Open Charge Map", "BLOCKED", "Configure the server-only OCM_API_KEY.");
if (vars.ORS_USE_AUTHORIZED === "true" && vars.ORS_API_KEY) {
  const url = (
    vars.ORS_BASE_URL || "https://api.heigit.org/openrouteservice"
  ).replace(/\/$/, "");
  const route = await probe(url + "/v2/directions/driving-car/geojson", {
    method: "POST",
    headers: {
      Authorization: vars.ORS_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      coordinates: [
        [73.1812, 22.3072],
        [73.195, 22.32],
      ],
    }),
  });
  add(
    "Real routing",
    route.status === 200 && route.body?.features?.[0]?.geometry
      ? "PASS"
      : "BLOCKED",
    { http_status: route.status },
  );
  const geo = await probe(
    "https://api.heigit.org/pelias/v1/search?text=Vadodara&size=1",
    { headers: { Authorization: vars.ORS_API_KEY } },
  );
  add(
    "Real geocoding",
    geo.status === 200 && Array.isArray(geo.body?.features)
      ? "PASS"
      : "BLOCKED",
    { http_status: geo.status },
  );
} else
  add(
    "Routing configuration",
    "BLOCKED",
    "Configure authorized routing before testing road plans.",
  );
const report = {
  checked_at: new Date().toISOString(),
  scope:
    "Read-only live diagnostics; no signup, import, migration or private user writes.",
  overall: checks.some((c) => ["FAIL", "BLOCKED"].includes(c.status))
    ? "BLOCKED"
    : "UNVERIFIED",
  checks,
};
await writeFile(
  "docs/backend-live-readiness.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
if (report.overall === "BLOCKED") process.exitCode = 1;
