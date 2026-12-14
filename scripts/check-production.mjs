import { readFile, readdir, writeFile } from "node:fs/promises";
import { loadEnv } from "vite";
import ts from "typescript";
const root = new URL("../", import.meta.url),
  checks = [];
const result = (area, status, detail) => checks.push({ area, status, detail });
const vars = loadEnv("production", process.cwd(), "VITE_");
try {
  const parsed=ts.parseConfigFileTextToJson('wrangler.jsonc',await readFile(new URL('wrangler.jsonc',root),'utf8'));
  if(parsed.error)throw new Error('Invalid Worker JSONC');
  const config=parsed.config;
  const production = config.env?.production,
    origins = (production?.vars?.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  const allowed =
    origins.length > 0 &&
    origins.every((origin) => {
      try {
        const url = new URL(origin);
        return (
          url.protocol === "https:" &&
          url.origin === origin &&
          !/localhost|127\.0\.0\.1/.test(url.hostname)
        );
      } catch {
        return false;
      }
    });
  result(
    "Worker production CORS",
    allowed ? "PASS" : "FAIL",
    "Configure wrangler.jsonc env.production.vars.ALLOWED_ORIGINS with the exact HTTPS frontend origin(s).",
  );
  result(
    "Worker production guard / quotas",
    production?.vars?.APP_ENV === "production" &&
      ["API_RATE_LIMITER", "JOURNEY_RATE_LIMITER"].every((name) =>
        production?.ratelimits?.some((binding) => binding.name === name),
      )
      ? "PASS"
      : "FAIL",
    "Production must enable the configuration guard and both rate-limit bindings.",
  );
} catch {
  result(
    "Worker production configuration",
    "FAIL",
    "The production Worker configuration could not be validated.",
  );
}
for (const key of ["VITE_SUPABASE_URL"]) {
  try {
    const url = new URL(vars[key]);
    if (
      url.protocol !== "https:" ||
      /localhost|127\.0\.0\.1|YOUR_|example\./i.test(url.host)
    )
      throw new Error();
    result(
      key,
      "PASS",
      "Configured HTTPS endpoint; reachability and hosted configuration remain unverified.",
    );
  } catch {
    result(
      key,
      "FAIL",
      "Set the production HTTPS endpoint before building for split hosting.",
    );
  }
}
try {
  const explicitApiOrigin = vars.VITE_API_BASE_URL;
  if (explicitApiOrigin) {
    const url = new URL(explicitApiOrigin);
    if (
      url.protocol !== "https:" ||
      /localhost|127\.0\.0\.1|YOUR_|example\./i.test(url.host)
    )
      throw new Error();
  } else {
    const vercel = JSON.parse(
      await readFile(new URL("vercel.json", root), "utf8"),
    );
    const rewrite = vercel.rewrites?.find(
      (entry) => entry.source === "/api/:path*",
    );
    const target = new URL(rewrite?.destination?.replace(/\/:path\*$/, "/health"));
    if (
      target.protocol !== "https:" ||
      target.pathname !== "/api/health" ||
      /localhost|127\.0\.0\.1|YOUR_|example\./i.test(target.host)
    )
      throw new Error();
  }
  result(
    "Production API routing",
    "PASS",
    explicitApiOrigin
      ? "Configured HTTPS API origin; reachability remains unverified."
      : "Vercel proxies /api requests to the existing HTTPS Worker.",
  );
} catch {
  result(
    "Production API routing",
    "FAIL",
    "Set VITE_API_BASE_URL or configure the Vercel /api rewrite to the existing HTTPS Worker.",
  );
}
const publicKey = vars.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
let privileged = publicKey.startsWith("sb_secret_");
try {
  privileged ||=
    JSON.parse(
      Buffer.from(publicKey.split(".")[1] ?? "", "base64url").toString(),
    ).role === "service_role";
} catch {}
result(
  "Frontend Supabase key",
  !publicKey || privileged || /YOUR_|fixture|placeholder/i.test(publicKey)
    ? "FAIL"
    : "PASS",
  privileged
    ? "Privileged keys must never be in frontend variables."
    : "Use only a publishable or legacy anon key.",
);
try {
  const names = await readdir(new URL("dist/assets/", root));
  let found = false;
  let devVars = "";
  try {
    devVars = await readFile(new URL(".dev.vars", root), "utf8");
  } catch {}
  const serverKeys = [
    ...devVars.matchAll(
      /^(OCM_API_KEY|ORS_API_KEY|SUPABASE_SERVICE_ROLE_KEY)\s*=\s*["']?([^\r\n"']+)/gm,
    ),
  ].filter(([, , v]) => v.trim().length > 16);
  for (const name of names.filter((n) => n.endsWith(".js"))) {
    const js = await readFile(new URL("dist/assets/" + name, root), "utf8");
    if (serverKeys.some(([, , v]) => js.includes(v.trim()))) found = true;
  }
  result(
    "Built bundle secret scan",
    found ? "FAIL" : "PASS",
    found
      ? "A configured server secret was found in a client bundle."
      : "Configured local server secrets were not found in JavaScript assets.",
  );
  const headers = await readFile(new URL("dist/_headers", root), "utf8"),
    redirects = await readFile(new URL("dist/_redirects", root), "utf8");
  result(
    "Static hosting assets",
    headers.includes("nosniff") && redirects.includes("/* /index.html 200")
      ? "PASS"
      : "FAIL",
    "Headers and SPA fallback copied into build; confirm hosting supports these files.",
  );
} catch {
  result("Production build", "FAIL", "Run npm run build first.");
}
for (const area of [
  "Hosted migrations / RLS",
  "Production Worker secrets / CORS",
  "Trusted calculated storage migration and server-only Supabase secret",
  "Supabase auth email and redirect URLs",
  "Authorized routing and charger provider terms / quotas",
  "Hosted smoke tests / monitoring",
])
  result(
    area,
    "UNVERIFIED",
    "Requires verification in the deployment environment; no production data was modified.",
  );
const report = { checks, ready: checks.every((c) => c.status === "PASS") };
console.log(JSON.stringify(report, null, 2));
if (process.argv.includes("--report"))
  await writeFile(
    new URL("../docs/phase06-production-check.json", import.meta.url),
    JSON.stringify(report, null, 2) + "\n",
  );
if (checks.some((c) => c.status === "FAIL")) process.exitCode = 1;
