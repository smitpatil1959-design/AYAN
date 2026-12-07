import { readFile, writeFile } from "node:fs/promises";
// Read-only application-API probes. No SQL, account creation, private row bodies,
// emails, provider imports, redirects, schema changes or deployment.
const vars = {};
for (const file of [".env.local", ".dev.vars"]) {
  try {
    for (const line of (await readFile(file, "utf8")).split(/\r?\n/)) {
      const match = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
}
const root = new URL(vars.SUPABASE_URL);
if (
  root.origin !== "https://fgrqdkqbtkzlyblynlth.supabase.co" ||
  root.username ||
  root.password
)
  throw new Error(
    "Configured project is not the intended AYAN application endpoint. No probes sent.",
  );
const publicKey = vars.SUPABASE_PUBLISHABLE_KEY;
const serverKey = vars.SUPABASE_SERVICE_ROLE_KEY;
async function probe(name, path, privileged = false, method = "HEAD") {
  const key = privileged ? serverKey : publicKey;
  if (!key) return { name, status: "UNVERIFIED", reason: "KEY_NOT_CONFIGURED" };
  try {
    const response = await fetch(new URL(path, root), {
      method,
      redirect: "manual",
      headers: {
        apikey: key,
        ...(privileged ? { Authorization: `Bearer ${key}` } : {}),
        Prefer: "count=exact",
      },
      signal: AbortSignal.timeout(8000),
    });
    const range = response.headers.get("content-range"),
      suffix = range?.split("/").at(-1);
    const result = {
      name,
      status: response.ok ? "PASS" : "UNVERIFIED",
      http_status: response.status,
      ...(suffix && /^\d+$/.test(suffix) ? { count: Number(suffix) } : {}),
    };
    if (name === "google_provider" && response.ok) {
      const body = await response.json();
      result.enabled = body.external?.google === true;
      result.status = result.enabled ? "PASS" : "BLOCKED";
    }
    return result;
  } catch {
    return { name, status: "UNVERIFIED", reason: "NETWORK_OR_TIMEOUT" };
  }
}
const checks = await Promise.all([
  probe("google_provider", "/auth/v1/settings", false, "GET"),
  ...["charging_comparisons", "journey_plans", "journeyproof_summaries"].map(
    (table) =>
      probe(
        `calculated_columns_${table}`,
        `/rest/v1/${table}?select=calculation_verified_at,request_id,request_hash&limit=0`,
        true,
      ),
  ),
  probe(
    "reviewed_published_variants",
    "/rest/v1/ev_variants?select=id&published=eq.true&verification_status=eq.verified",
    true,
  ),
  probe(
    "active_india_directory_stations",
    "/rest/v1/charging_stations?select=id&archived_at=is.null&country_code=eq.IN",
    true,
  ),
]);
const report = {
  checked_at: new Date().toISOString(),
  production_certified: false,
  scope:
    "Read-only Auth configuration boolean and Data API HEAD/count probes. This does not verify migration history, RLS, authenticated saves, live status or deployment.",
  checks,
};
await writeFile(
  "docs/hosted-readonly-remediation-2026-12-02.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
