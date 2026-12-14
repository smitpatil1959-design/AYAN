import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
test("Vercel supports protected/auth deep links without rewriting API or static resources to HTML", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.outputDirectory, "dist");
  assert.equal(config.buildCommand, "npm run build");
  assert.equal(
    config.rewrites.find((r: { source: string }) => r.source === "/api/:path*")
      ?.destination,
    "https://ayan-api-production.smitpatil1959.workers.dev/api/:path*",
  );
  assert.ok(config.rewrites.some((r: { source: string }) => r.source === "/auth/:path*"));
  assert.ok(config.rewrites.some((r: { source: string }) => r.source === "/app/:path*"));
  assert.ok(!config.rewrites.some((r: { source: string; destination: string }) => r.source.includes("assets") || r.source === "/(.*)" || (r.source.includes("api") && r.destination === "/index.html")));
  const workerText = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const worker = ts.parseConfigFileTextToJson("wrangler.jsonc", workerText).config;
  assert.equal(
    worker.env.production.vars.ALLOWED_ORIGINS,
    "https://ayan-khaki.vercel.app",
  );
  const headers = new Map(config.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]));
  assert.match(String(headers.get("Permissions-Policy")), /geolocation=\(self\)/);
  assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  const ignore = await readFile(new URL("../.vercelignore", import.meta.url), "utf8");
  for (const line of [".env*", ".dev.vars*", "scratch", "test-results"])
    assert.ok(ignore.split(/\r?\n/).includes(line));
});
