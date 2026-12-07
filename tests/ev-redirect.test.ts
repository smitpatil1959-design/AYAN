import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "../src/auth/redirect";
test("garage deep links survive sign-in without allowing external redirects", () => {
  for (const path of [
    "/app",
    "/app/settings",
    "/app/garage",
    "/app/garage/new",
    "/app/garage/compatibility",
    "/app/garage/11111111-1111-4111-8111-111111111111",
  ])
    assert.equal(safeNext(path), path);
  for (const value of [
    null,
    undefined,
    42,
    "//evil.example",
    "https://evil.example",
    "/app/../evil",
    "/app/%2f%2fevil",
    "/app/garage/new?next=https://evil.example",
  ])
    assert.equal(safeNext(value), "/app");
});
