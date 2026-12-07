import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { safeNext } from "../src/auth/redirect";
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture",
  ALLOWED_ORIGINS: "https://ayan.example",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
test("Every JourneyProof endpoint including received shares and exports requires a verified session", async () => {
  const id = crypto.randomUUID();
  for (const [method, path] of [
    ["GET", "/proofs"],
    ["POST", "/proofs"],
    ["GET", `/proofs/${id}`],
    ["PATCH", `/proofs/${id}`],
    ["DELETE", `/proofs/${id}`],
    ["GET", `/proofs/${id}/export`],
    ["GET", `/proofs/${id}/shares`],
    ["POST", `/proofs/${id}/shares`],
    ["DELETE", `/proofs/${id}/shares/${id}`],
    ["GET", `/shared/${id}`],
  ]) {
    const response = await app.request(
      "/api/journeyproof" + path,
      { method },
      env,
    );
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});
test("JourneyProof links and allowlisted planner query survive authentication without external redirects", () => {
  const id = crypto.randomUUID();
  for (const path of [
    `/app/journeyproof/shared/${id}`,
    `/app/journeyproof?proof=${id}`,
    `/app/journeyproof?journey=${id}&route=distance`,
    `/app/journeys?journey=${id}`,
  ])
    assert.equal(safeNext(path), path);
  for (const value of [
    "//evil.example/app/journeyproof",
    "/app/journeyproof?next=https://evil.example",
    "/app/journeyproof/shared/not-a-uuid",
    "/app/journeyproof#evil",
    "/app\\evil",
  ])
    assert.equal(safeNext(value), "/app");
});
