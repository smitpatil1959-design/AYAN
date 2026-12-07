import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { costUser, costVehicle, costStation } from "../fixtures/truecost";
import { tripInput, tripResult } from "../fixtures/saferoute";
import { buildProof } from "../../shared/journeyproof";
import type { SavedProof, ReceivedProof } from "../../shared/journeyproof";
const journeyId = "88888888-8888-4888-8888-888888888888",
  proofId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  shareId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
async function setup(
  page: Page,
  options: { blocker?: boolean; shared?: boolean; network?: boolean } = {},
) {
  const summary = buildProof(
    tripResult(),
    "time",
    new Map([1, 2].map((i) => [costStation(i).id, costStation(i)])),
    costVehicle.paths,
    "suv",
  );
  const proofs = new Map<string, SavedProof>(),
    shares = new Map<string, any>(),
    calls: { path: string; body: any; method: string }[] = [];
  await page.addInitScript((uid) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem(
      "sb-qa-fixture-auth-token",
      JSON.stringify({
        access_token:
          "eyJhbGciOiJIUzI1NiJ9." +
          btoa(JSON.stringify({ sub: uid, exp })) +
          ".test_only",
        refresh_token: "fixture",
        expires_at: exp,
        expires_in: 3600,
        token_type: "bearer",
        user: {
          id: uid,
          aud: "authenticated",
          role: "authenticated",
          email: "fixture@example.invalid",
          app_metadata: {},
          user_metadata: {},
          created_at: "2026-11-18T00:00:00Z",
        },
      }),
    );
  }, costUser);
  await page.route("https://qa-fixture.supabase.co/**", (r) =>
    r.fulfill({ json: { id: costUser, email: "fixture@example.invalid" } }),
  );
  await page.route("https://tiles.openfreemap.org/**", (r) =>
    r.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          {
            id: "qa-background",
            type: "background",
            paint: { "background-color": "#eeeadd" },
          },
        ],
      },
    }),
  );
  await page.route("**/api/**", async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      p = url.pathname,
      method = req.method(),
      body = req.postData() ? req.postDataJSON() : null;
    calls.push({ path: p, body, method });
    let data: any = null;
    if (p === "/api/ev/garage")
      data = {
        vehicles: [
          {
            id: costVehicle.id,
            user_id: costUser,
            nickname: "TEST EV",
            category_id: "suv",
            manufacturer: "TEST",
            model: "ONLY",
            variant: "",
            specs: { battery_usable_kwh: 50 },
            capabilities: costVehicle.paths,
            catalog: null,
            is_active: true,
            is_default: true,
          },
        ],
        active_vehicle_id: costVehicle.id,
        default_vehicle_id: costVehicle.id,
        next_offset: null,
      };
    else if (p === "/api/auth/me")
      data = {
        id: costUser,
        email: "fixture@example.invalid",
        roles: ["driver"],
      };
    else if (p === "/api/profile")
      data = {
        id: costUser,
        full_name: "Fixture Driver",
        country_code: "IN",
        preferred_language: "en",
      };
    else if (p === "/api/saferoute/config") data = { configured: true };
    else if (p === "/api/saferoute/journeys")
      data = {
        journeys: [
          {
            id: journeyId,
            name: "TEST PRIVATE JOURNEY",
            input: tripInput,
            snapshot: tripResult(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
        next_offset: null,
      };
    else if (p === "/api/truecost/comparisons")
      data = { comparisons: [], next_offset: null };
    else if (p === "/api/stations")
      data = {
        stations: [costStation(1), costStation(2)],
        pagination: { next_offset: null },
        total_count: 2,
      };
    else if (p === "/api/journeyproof/proofs" && method === "POST") {
      if (options.network) return r.abort("failed");
      if (options.blocker)
        return r.fulfill({
          status: 503,
          json: {
            error: {
              code: "ROUTING_NOT_CONFIGURED",
              message:
                "Authorized routing is not configured. Configure the Worker provider first.",
            },
          },
        });
      data = {
        id: proofId,
        name: body.name,
        journey_id: journeyId,
        summary,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      proofs.set(proofId, data);
    } else if (p === "/api/journeyproof/proofs")
      data = {
        proofs: [...proofs.values()].map(({ summary: _, ...p }) => p),
        next_offset: null,
      };
    else if (p === `/api/journeyproof/proofs/${proofId}/shares`) {
      if (method === "POST") {
        data = {
          id: shareId,
          recipient_id: body.recipient_id,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        };
        shares.set(shareId, data);
      } else data = [...shares.values()];
    } else if (p === `/api/journeyproof/proofs/${proofId}/shares/${shareId}`) {
      shares.delete(shareId);
      data = { id: shareId };
    } else if (p === `/api/journeyproof/proofs/${proofId}`) {
      if (method === "DELETE") {
        proofs.delete(proofId);
        shares.clear();
        data = { id: proofId };
      } else data = proofs.get(proofId);
    } else if (p === `/api/journeyproof/shared/${shareId}`) {
      if (!options.shared)
        return r.fulfill({
          status: 404,
          json: {
            error: {
              code: "SHARE_UNAVAILABLE",
              message:
                "This share is expired, revoked, or belongs to a different signed-in account.",
            },
          },
        });
      const redacted: ReceivedProof = {
        version: "journeyproof-shared-1",
        generated_at: summary.generated_at,
        status: summary.status,
        battery: summary.battery,
        distance_m: summary.route.distance_m,
        elapsed_s: summary.route.elapsed_s,
        charging_minutes: summary.route.charging_minutes,
        charging_costs: summary.charging_costs,
        charging_cost_complete: summary.charging_cost_complete,
        stop_count: summary.stops.length,
        backup_count: 0,
        warnings: [
          "Exact locations, vehicle and station names are omitted. Recheck before travel.",
        ],
      };
      data = {
        id: shareId,
        expires_at: new Date(Date.now() + 86400000).toISOString(),
        summary: redacted,
      };
    }
    await r.fulfill({ json: { data } });
  });
  return { proofs, shares, calls };
}
test("JourneyProof generates, saves, reopens, exports private JSON, creates and revokes recipient access, then deletes", async ({
  page,
}, info) => {
  const fixture = await setup(page);
  await page.goto(`/app/journeyproof?journey=${journeyId}&route=time`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    page.getByRole("heading", { name: "Your trip readiness." }),
  ).toBeVisible();
  await page
    .getByLabel("Summary name", { exact: true })
    .fill("TEST READINESS ONLY");
  await page
    .getByRole("button", { name: "Generate & save summary", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "TEST READINESS ONLY", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".jp-readiness h2")).toHaveText(
    "Needs verification",
  );
  await expect(page.locator(".jp-facts").first()).toContainText(
    "Unknown — confirm with operator",
  );
  expect(fixture.proofs.size).toBe(1);
  expect(
    fixture.calls.find(
      (c) => c.path === "/api/journeyproof/proofs" && c.method === "POST",
    )?.body,
  ).toEqual({
    journey_id: journeyId,
    route: "time",
    name: "TEST READINESS ONLY",
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "TEST READINESS ONLY", exact: true }),
  ).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("ayan-journeyproof.json");
  const data = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(data.summary.start.label).toBe("TEST START");
  expect(data.summary.version).toBe("journeyproof-1");
  await page
    .getByLabel("Recipient AYAN account ID", { exact: true })
    .fill("66666666-6666-4666-8666-666666666666");
  await page
    .getByRole("button", { name: "Create private link", exact: true })
    .click();
  await expect(
    page.getByLabel("Private share link", { exact: true }),
  ).toHaveValue(new RegExp(`/app/journeyproof/shared/${shareId}`));
  expect(fixture.shares.size).toBe(1);
  await page
    .getByRole("button", { name: "Revoke access", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Revoke access", exact: true }),
  ).toHaveCount(0);
  expect(fixture.shares.size).toBe(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("journeyproof.png"),
    fullPage: true,
  });
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".jp-sharing")).toBeHidden();
  await expect(page.locator(".jp-document details").first()).toHaveAttribute(
    "open",
    "",
  );
  const pdf = await page.pdf({
    path: info.outputPath("journeyproof-private-print.pdf"),
    format: "A4",
    printBackground: true,
  });
  expect(pdf.byteLength).toBeGreaterThan(1000);
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Delete summary", exact: true })
    .click();
  await expect(
    page.getByText("Summary deleted and shares revoked.", { exact: true }),
  ).toBeVisible();
  expect(fixture.proofs.size).toBe(0);
});
test("JourneyProof recipient view omits private locations and names; expired or foreign access returns a blocker", async ({
  page,
}) => {
  await setup(page, { shared: true });
  await page.goto(`/app/journeyproof/shared/${shareId}`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    page.getByRole("heading", { name: "A journey, shared with you." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Journey readiness overview" }),
  ).toBeVisible();
  for (const secret of [
    "TEST START",
    "TEST DESTINATION",
    "SYNTHETIC TEST EV",
    "TEST PRIVATE JOURNEY",
  ])
    await expect(page.getByText(secret, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export JSON" })).toHaveCount(
    0,
  );
  await page.route(`**/api/journeyproof/shared/${shareId}`, (r) =>
    r.fulfill({
      status: 404,
      json: {
        error: {
          code: "SHARE_UNAVAILABLE",
          message:
            "This share is expired, revoked, or belongs to a different signed-in account.",
        },
      },
    }),
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "This share is unavailable." }),
  ).toBeVisible();
});
test("JourneyProof provider and network errors never fabricate a saved readiness result", async ({
  page,
}) => {
  await setup(page, { blocker: true });
  await page.goto(`/app/journeyproof?journey=${journeyId}`, {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: "Generate & save summary", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Authorized routing is not configured",
  );
  await expect(page.locator(".jp-document")).toHaveCount(0);
  await page.route("**/api/journeyproof/proofs", (r) =>
    r.request().method() === "POST" ? r.abort("failed") : r.fallback(),
  );
  await page
    .getByRole("button", { name: "Generate & save summary", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("could not reach");
  await expect(page.locator(".jp-document")).toHaveCount(0);
});
test("Workspace retains unsaved planning and comparison inputs across tools and surfaces an offline warning", async ({
  page,
}, info) => {
  await setup(page);
  const nav = async (path: string) => {
    await page
      .getByRole("navigation", { name: "Driver workspace" })
      .locator('a[href="' + path + '"]')
      .click();
  };
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await page
    .getByLabel("Start place name", { exact: true })
    .fill("Vadodara draft only");
  await page
    .getByLabel("Destination place name", { exact: true })
    .fill("Ahmedabad draft only");
  await nav("/app/compare");
  await page.locator("input[type=range]").first().fill("33");
  await nav("/app/journeyproof");
  await nav("/app/journeys");
  await expect(
    page.getByLabel("Start place name", { exact: true }),
  ).toHaveValue("Vadodara draft only");
  await nav("/app/compare");
  await expect(page.locator("input[type=range]").first()).toHaveValue("33");
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.locator(".ws-connection-status")).toContainText(
    "You're offline",
  );
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator(".ws-connection-status")).toHaveCount(0);
});
for (const width of [390, 820, 1440])
  test(`JourneyProof fits ${width}px with real missing-data warnings`, async ({
    page,
  }) => {
    test.setTimeout(45000);
    await setup(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/app/journeyproof?journey=${journeyId}`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("button", { name: "Generate & save summary", exact: true })
      .click();
    await expect(page.locator(".jp-document")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator(".jp-readiness")).toContainText(
      "Needs verification",
    );
  });
