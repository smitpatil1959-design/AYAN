import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

test("Journey notification clicks focus AYAN and never navigate to supplied external URLs", async () => {
  const handlers = new Map<string, (event: any) => void>();
  let focused = 0,
    opened = "",
    closed = 0;
  let windows: any[] = [
    {
      url: "https://untrusted.invalid/app/journeys",
      focus: () => {
        throw new Error("External client");
      },
    },
    {
      url: "https://ayan.fixture.invalid/app/journeys",
      focus: async () => {
        focused++;
      },
    },
  ];
  runInNewContext(await readFile("public/journey-alerts-sw.js", "utf8"), {
    URL,
    self: {
      location: { origin: "https://ayan.fixture.invalid" },
      skipWaiting() {},
      addEventListener(name: string, handler: (event: any) => void) {
        handlers.set(name, handler);
      },
      clients: {
        claim: async () => {},
        matchAll: async () => windows,
        openWindow: async (url: string) => {
          opened = url;
        },
      },
    },
  });
  let pending: Promise<unknown> = Promise.resolve();
  const event = {
    notification: {
      data: { url: "https://untrusted.invalid" },
      close() {
        closed++;
      },
    },
    waitUntil(p: Promise<unknown>) {
      pending = p;
    },
  };
  handlers.get("notificationclick")!(event);
  await pending;
  assert.equal(focused, 1);
  assert.equal(closed, 1);
  assert.equal(opened, "");
  windows = [];
  handlers.get("notificationclick")!(event);
  await pending;
  assert.equal(opened, "/app/journeys");
  assert.equal(handlers.has("fetch"), false);
  assert.equal(handlers.has("push"), false);
});
