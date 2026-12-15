import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { costUser, costVehicle } from "../fixtures/truecost";
import { tripInput, tripResult, tripModel } from "../fixtures/saferoute";
import type { JourneyInput, JourneyResult } from "../../shared/saferoute";
// Synthetic directory pins deliberately carry no compatibility/battery guarantee.
const corridorPins = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    name: "TEST corridor charger",
    latitude: 22.04,
    longitude: 73.8,
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    name: "TEST off-route charger",
    latitude: 26,
    longitude: 73.8,
  },
];
async function setup(page: Page, configured = true, withTurnGuidance = false) {
  await page.addInitScript(
    ({ uid }) => {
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
    },
    { uid: costUser },
  );
  await page.route("https://qa-fixture.supabase.co/**", (r) =>
    r.fulfill({ json: { id: costUser, email: "fixture@example.invalid" } }),
  );
  // Offline basemap fixture exercises real MapLibre road/marker layers without contacting a tile service.
  await page.route("https://tiles.openfreemap.org/**", (r) =>
    r.request().url().endsWith(".pbf")
      ? r.fulfill({
          contentType: "application/x-protobuf",
          body: Buffer.alloc(0),
        })
      : r.fulfill({
          json: {
            version: 8,
            glyphs:
              "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            sources: {},
            layers: [
              {
                id: "qa-background",
                type: "background",
                paint: { "background-color": "#eeeee3" },
              },
            ],
          },
        }),
  );
  const vehicle = {
    id: costVehicle.id,
    user_id: costUser,
    nickname: costVehicle.name,
    category_id: "suv",
    manufacturer: "TEST",
    model: "ONLY",
    specs: { battery_usable_kwh: 50, energy_kwh_per_100km: 20 },
    capabilities: costVehicle.paths,
    is_active: true,
    is_default: true,
  };
  const stored = new Map<
    string,
    {
      id: string;
      name: string;
      input: JourneyInput;
      snapshot: JourneyResult;
      created_at: string;
      updated_at: string;
    }
  >();
  let recalculations = 0,
    plans = 0;
  await page.route("**/api/**", async (r) => {
    const request = r.request(),
      p = new URL(request.url()).pathname,
      method = request.method();
    let data: unknown = null;
    if (p === "/api/ev/garage")
      data = {
        vehicles: [vehicle],
        active_vehicle_id: vehicle.id,
        default_vehicle_id: vehicle.id,
        next_offset: null,
      };
    else if (p.startsWith("/api/ev/garage/")) data = vehicle;
    else if (p === "/api/auth/me") data = { id: costUser, roles: ["driver"] };
    else if (p === "/api/stations/map")
      data = {
        stations: corridorPins,
        pagination: { next_offset: null, scan_limited: false, scanned: 2 },
      };
    else if (p === "/api/stations")
      data = {
        stations: [],
        pagination: { next_offset: null, scan_limited: false, scanned: 0 },
        coverage: { state: "cached", message: "TEST SOURCE ONLY" },
      };
    else if (p === "/api/saferoute/config") data = { configured };
    else if (p === "/api/saferoute/locations")
      data = [tripInput.start, tripInput.destination];
    else if (p === "/api/saferoute/plan" || p === "/api/saferoute/simulate") {
      if (!configured) {
        await r.fulfill({
          status: 503,
          json: {
            error: {
              code: "ROUTING_NOT_CONFIGURED",
              message:
                "SafeRoute needs an authorized openrouteservice configuration.",
            },
          },
        });
        return;
      }
      plans++;
      const b = request.postDataJSON();
      const result = tripResult(b.input ?? b, b.failed_station_id);
      if (withTurnGuidance)
        for (const route of result.routes)
          route.legs.forEach((leg, index) => {
            leg.steps = [
              {
                instruction:
                  index === 0
                    ? "Continue on TEST ROAD"
                    : "Turn right onto TEST ROAD",
                name: "TEST ROAD",
                distance_m: leg.distance_m,
                duration_s: leg.duration_s,
                type: index === 0 ? 11 : 1,
                way_points: [0, Math.max(0, leg.coordinates.length - 1)],
              },
            ];
          });
      data = result;
    } else if (p === "/api/saferoute/journeys" && method === "GET")
      data = { journeys: [...stored.values()], next_offset: null };
    else if (p === "/api/saferoute/journeys" && method === "POST") {
      const b = request.postDataJSON(),
        id = "88888888-8888-4888-8888-888888888888";
      stored.set(id, {
        id,
        name: b.name,
        input: b.input,
        snapshot: tripResult(b.input),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      data = { id };
    } else if (p.startsWith("/api/saferoute/journeys/")) {
      const id = p.split("/")[4],
        row = stored.get(id)!;
      if (method === "DELETE") {
        stored.delete(id);
        data = { id };
      } else if (method === "PATCH") {
        const b = request.postDataJSON();
        stored.set(id, {
          ...row,
          name: b.name,
          input: b.input,
          snapshot: tripResult(b.input),
        });
        data = { id };
      } else if (p.endsWith("/recalculate")) {
        recalculations++;
        row.snapshot = tripResult(row.input);
        data = row.snapshot;
      } else data = row;
    }
    await r.fulfill({ json: { data } });
  });
  return { stored, recalculations: () => recalculations, plans: () => plans };
}
async function endpoints(page: Page) {
  await page.getByLabel("Start place name").fill("TEST START");
  await page.getByRole("option", { name: "TEST START", exact: true }).click();
  await page.getByLabel("Destination place name").fill("TEST DESTINATION");
  await page
    .getByRole("option", { name: "TEST DESTINATION", exact: true })
    .click();
}
test("SafeRoute plans, compares, simulates a failed charger, saves, edits, recalculates and deletes private journeys", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const fixture = await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", {
      name: "Plan your next trip.",
    }),
  ).toBeVisible();
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your road ahead" }),
  ).toBeVisible();
  await expect(page.locator(".sr-stop")).toHaveCount(1);
  await page.getByRole("tab", { name: "Trip plan", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Compare evaluated routes" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Battery profile/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Distance option", exact: false })
    .click();
  await expect(
    page.getByRole("button", { name: /Distance option/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Estimated time option/ }).click();
  await page
    .getByRole("button", { name: "Simulate failure at TEST STATION 1" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Charger failure scenario" }),
  ).toBeVisible();
  await expect(page.locator(".sr-stop h3")).toHaveText("TEST STATION 2");
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await page.getByRole("tab", { name: "Save", exact: true }).click();
  await page
    .getByLabel("Journey name", { exact: true })
    .fill("SYNTHETIC QA ONLY");
  await page.getByRole("button", { name: "Save journey", exact: true }).click();
  await expect(
    page.getByText("Journey saved. Recalculate before travel."),
  ).toBeVisible();
  expect(fixture.stored.size).toBe(1);
  await page.getByRole("tab", { name: "Saved", exact: true }).click();
  await page
    .getByRole("button", { name: "Open SYNTHETIC QA ONLY", exact: true })
    .click();
  await expect(page.locator(".jr-readiness")).toContainText("Saved estimate");
  await page.getByRole("tab", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Update saved journey" }),
  ).toBeDisabled();
  await page.getByLabel("Journey name", { exact: true }).fill("EDITED QA ONLY");
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await page.getByRole("tab", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Update saved journey" }).click();
  await page.getByRole("tab", { name: "Saved", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Open EDITED QA ONLY" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Recalculate EDITED QA ONLY", exact: true })
    .click();
  await expect(
    page.getByText(
      /Saved journey recalculated; snapshot uses its saved vehicle/,
    ),
  ).toBeVisible();
  expect(fixture.recalculations()).toBe(1);
  const showMap = page.getByRole("button", {
    name: "Show full map",
    exact: true,
  });
  if (await showMap.isVisible()) await showMap.click();
  await expect(page.locator(".sr-map[data-route-ready=true]")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("saferoute.png"),
    fullPage: true,
  });
  const showList = page.getByRole("button", {
    name: "Show charger list",
    exact: true,
  });
  if (await showList.isVisible()) await showList.click();
  await page.getByRole("tab", { name: "Saved", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete EDITED QA ONLY", exact: true })
    .click();
  await expect(page.getByText("Saved journey deleted.")).toBeVisible();
  expect(fixture.stored.size).toBe(0);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("SafeRoute hides stale predictions, reports insufficient battery and does not fabricate a charging plan", async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 690, height: 666 });
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await page.getByLabel("Starting battery", { exact: true }).focus();
  await page.getByLabel("Starting battery", { exact: true }).press("Home");
  await expect(page.locator(".sr-map")).toBeVisible();
  await expect(page.locator(".sr-map")).toHaveAttribute(
    "data-road-segments",
    "0",
  );
  await expect(page.getByText(/Inputs or selected EV changed/)).toBeVisible();
  await expect(page.locator(".tp-feedback")).toHaveCSS("overflow-y", "visible");
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter(
          (element) =>
            element.scrollHeight > element.clientHeight + 1 &&
            ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
        )
        .map((element) => element.className),
    ),
  ).toEqual(["tp-panel-scroll"]);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await expect(page.locator(".sr-stop")).toHaveCount(0);
  await expect(page.locator(".sr-warnings")).toContainText(
    "No feasible plan found",
  );
  await expect(page.locator(".sr-warnings")).toContainText(
    "Starting battery is already below",
  );
});
test("SafeRoute missing provider keeps a basemap without fabricated road geometry", async ({
  page,
}) => {
  await setup(page, false);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByText("Routing setup required", { exact: true }),
  ).toBeVisible();
  await endpoints(page);
  await expect(
    page.getByRole("button", { name: "Plan my journey", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".sr-map")).toBeVisible();
  await expect(page.locator(".sr-map")).toHaveAttribute(
    "data-road-segments",
    "0",
  );
});
test("SafeRoute suggests places automatically and requires choosing a result", async ({
  page,
}) => {
  const fixture = await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("button", { name: /Find start|Find destination/ }),
  ).toHaveCount(0);
  await page.getByLabel("Start place name").fill("Fi");
  await page.getByRole("option", { name: "TEST START", exact: true }).click();
  await expect(
    page
      .getByRole("group", { name: "Start", exact: true })
      .locator(".sr-location-selected"),
  ).toContainText("TEST START");
  await page.getByLabel("Destination place name").fill("TEST DESTINATION");
  await page
    .getByRole("option", { name: "TEST DESTINATION", exact: true })
    .click();
  expect(tripModel.vehicle_id).toBe(costVehicle.id);
  await page.getByLabel("Start place name").fill("A different place");
  await expect(
    page
      .getByRole("group", { name: "Start", exact: true })
      .locator(".sr-location-selected"),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Choose a search result");
  expect(fixture.plans()).toBe(0);
});

test("SafeRoute place suggestions support keyboard selection, Escape and swapping", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("combobox", { name: "Start place name" });
  const destination = page.getByRole("combobox", {
    name: "Destination place name",
  });
  await start.fill("Fi");
  await expect(
    page.getByRole("listbox", { name: "Start suggestions" }),
  ).toBeVisible();
  await start.press("ArrowDown");
  await start.press("Enter");
  await expect(start).toHaveValue("TEST START");
  await expect(start).toHaveAttribute("aria-expanded", "false");
  await destination.fill("Fi");
  await expect(
    page.getByRole("listbox", { name: "Destination suggestions" }),
  ).toBeVisible();
  await destination.press("Escape");
  await expect(destination).toHaveAttribute("aria-expanded", "false");
  await destination.fill("Fix");
  await page
    .getByRole("option", { name: "TEST DESTINATION", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Swap start and destination" })
    .click();
  await expect(start).toHaveValue("TEST DESTINATION");
  await expect(destination).toHaveValue("TEST START");
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("SafeRoute waits for typing and keeps only results for the latest query", async ({
  page,
}) => {
  await setup(page);
  const queries: string[] = [];
  let releaseOld!: () => void;
  let oldStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    oldStarted = resolve;
  });
  const released = new Promise<void>((resolve) => {
    releaseOld = resolve;
  });
  await page.route("**/api/saferoute/locations?**", async (route) => {
    const query = new URL(route.request().url()).searchParams.get("q")!;
    queries.push(query);
    if (query === "Va") {
      oldStarted();
      await released;
    }
    await route
      .fulfill({
        json: { data: [{ label: `${query} TEST, India`, lat: 22, lon: 73 }] },
      })
      .catch(() => {});
  });
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("combobox", { name: "Start place name" });
  await start.fill("V");
  await page.waitForTimeout(500);
  expect(queries).toEqual([]);
  await start.fill("Va");
  await started;
  await start.fill("Dh");
  await start.fill("Dhu");
  await expect(
    page.getByRole("option", { name: "Dhu TEST, India", exact: true }),
  ).toBeVisible();
  releaseOld();
  await expect(
    page.getByRole("option", { name: "Va TEST, India", exact: true }),
  ).toHaveCount(0);
  expect(queries).toEqual(["Va", "Dhu"]);
});

test("SafeRoute handles missing place results and network failures without choosing coordinates", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/saferoute/locations?**", (route) => {
    const query = new URL(route.request().url()).searchParams.get("q");
    return query === "Empty"
      ? route.fulfill({ json: { data: [] } })
      : route.fulfill({
          status: 503,
          json: {
            error: {
              code: "PLACE_SEARCH_UNAVAILABLE",
              message: "TEST place service unavailable",
            },
          },
        });
  });
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("combobox", { name: "Start place name" });
  await start.fill("Empty");
  await expect(
    page.getByRole("status").filter({ hasText: "No matches yet" }),
  ).toBeVisible();
  await start.fill("Failure");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "TEST place service unavailable" }),
  ).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(
    page
      .getByRole("group", { name: "Start", exact: true })
      .locator(".sr-location-selected"),
  ).toHaveCount(0);
});

test("SafeRoute can use a precise device location as the journey start", async ({
  page,
}) => {
  await setup(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition(success: PositionCallback) {
          success({
            coords: {
              latitude: 22.3072,
              longitude: 73.1812,
              accuracy: 8,
            },
            timestamp: Date.now(),
          } as GeolocationPosition);
        },
      },
    });
  });
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Use current location" }).click();
  const start = page.getByRole("combobox", { name: "Start place name" });
  await expect(start).toHaveValue("Current location · 22.30720, 73.18120");
  await expect(
    page
      .getByRole("group", { name: "Start", exact: true })
      .locator(".sr-place-status"),
  ).toContainText("estimated accuracy ±8 m");
});

test("SafeRoute tablet layout keeps map and controls within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 1100 });
  await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Show full map", exact: true })
    .click();
  await expect(page.locator(".sr-map[data-route-ready=true]")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("SafeRoute anonymous visitors are routed to sign in", async ({ page }) => {
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/auth\/sign-in/);
});

test("SafeRoute full map and trip panel fit desktop, tablet, phone and landscape", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  for (const [width, height] of [
    [1440, 900],
    [768, 900],
    [690, 666],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".tp-map-stage")).toBeVisible();
    const map = await page.locator(".tp-map-stage").boundingBox();
    expect(map!.height).toBeGreaterThan(Math.max(150, height - 220));
    const panel = await page.locator(".tp-panel").boundingBox();
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.x + panel!.width).toBeLessThanOrEqual(width);
    expect(panel!.y + panel!.height).toBeLessThanOrEqual(height);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight + 1,
      ),
    ).toBe(true);
    if (width === 690) {
      expect(
        await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>("*"))
            .filter(
              (element) =>
                element.scrollHeight > element.clientHeight + 1 &&
                ["auto", "scroll"].includes(
                  getComputedStyle(element).overflowY,
                ),
            )
            .map((element) => element.className),
        ),
      ).toEqual(["tp-panel-scroll"]);
    }
    const collapse = page.getByRole("button", {
      name: "Show more map",
      exact: true,
    });
    if (await collapse.isVisible()) {
      await collapse.click();
      await expect(page.locator(".sr-trip-explorer")).toHaveAttribute(
        "data-expanded",
        "false",
      );
      await page
        .getByRole("button", { name: "Show trip details", exact: true })
        .click();
    }
    await page.getByRole("button", { name: "Journey", exact: true }).click();
  }
});
test("SafeRoute swaps selected places without retaining an old route", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Swap start and destination", exact: true })
    .click();
  await expect(page.getByLabel("Start place name")).toHaveValue(
    "TEST DESTINATION",
  );
  await expect(page.getByLabel("Destination place name")).toHaveValue(
    "TEST START",
  );
  await expect(page.locator(".sr-map")).toHaveAttribute(
    "data-road-segments",
    "0",
  );
});

test("SafeRoute shows sourced corridor chargers without promoting them into planned stops", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  const list = page.getByRole("region", {
    name: "Charging locations along the selected route",
  });
  await expect(
    list.getByText("TEST corridor charger", { exact: true }),
  ).toBeVisible();
  await expect(
    list.getByText("TEST off-route charger", { exact: true }),
  ).toHaveCount(0);
  await expect(
    list.getByRole("button", { name: /TEST corridor charger/ }),
  ).toHaveAttribute("data-kind", "nearby");
  await expect(page.locator(".sr-map")).toHaveAttribute(
    "data-nearby-locations",
    "1",
  );
  await expect(page.locator(".sr-stop")).toHaveCount(1);
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await page.getByLabel("Starting battery", { exact: true }).focus();
  await page.getByLabel("Starting battery", { exact: true }).press("Home");
  await expect(page.locator(".sr-map")).toHaveAttribute(
    "data-nearby-locations",
    "0",
  );
});

test("SafeRoute explains when the browser cannot create a WebGL map context", async ({
  page,
}) => {
  await setup(page);
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => null,
    });
  });
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".sr-map-notice")).toContainText(
    "could not create the map's WebGL context",
  );
});

test("SafeRoute keeps known corridor sites when charging source refresh fails", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/stations?**", (r) =>
    r.fulfill({
      status: 503,
      json: { error: { message: "TEST source unavailable" } },
    }),
  );
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  const list = page.getByRole("region", {
    name: "Charging locations along the selected route",
  });
  await expect(
    list.getByText("TEST corridor charger", { exact: true }),
  ).toBeVisible();
  await expect(list.getByText(/Source coverage is partial/)).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator(".sr-map")).toHaveAttribute(
    "data-nearby-locations",
    "1",
  );
});

test("Planning keeps charger results in one scroll area and preserves entered places", async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 690, height: 666 });
  const stations = Array.from({ length: 40 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    name: `SYNTHETIC route location ${String(index + 1).padStart(2, "0")}`,
    latitude: 22,
    longitude: 73.4 + index * 0.01,
  }));
  await page.route("**/api/stations/map?**", (r) =>
    r.fulfill({
      json: {
        data: {
          stations,
          pagination: {
            next_offset: null,
            scan_limited: false,
            scanned: stations.length,
          },
        },
      },
    }),
  );
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await expect(page.locator(".sr-trip-explorer")).toHaveAttribute(
    "data-view",
    "results",
  );
  await expect(
    page.getByRole("combobox", { name: "Start place name" }),
  ).toBeHidden();
  await expect(page.getByRole("tab", { name: /^Chargers/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const browser = page.getByRole("region", {
    name: "Charging locations along the selected route",
    exact: true,
  });
  await expect(browser.locator(".tp-corridor-site")).toHaveCount(20);
  await page
    .getByRole("searchbox", { name: "Search chargers on this route" })
    .fill("location 40");
  await expect(browser.locator(".tp-corridor-site")).toHaveCount(1);
  await expect(browser.locator(".tp-corridor-site")).toContainText(
    "location 40",
  );
  await page
    .getByRole("searchbox", { name: "Search chargers on this route" })
    .fill("");
  await browser.getByRole("button", { name: /Show more locations/ }).click();
  await expect(browser.locator(".tp-corridor-list")).toHaveCSS(
    "overflow-y",
    "visible",
  );
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter(
          (element) =>
            element.scrollHeight > element.clientHeight + 1 &&
            ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
        )
        .map((element) => element.className),
    ),
  ).toEqual(["tp-panel-scroll"]);
  const panelScroll = page.locator(".tp-panel-scroll");
  await panelScroll.evaluate((element) =>
    element.scrollTo(0, element.scrollHeight),
  );
  expect(
    await panelScroll.evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "Trip plan", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Trip details", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Start place name" }),
  ).toHaveValue("TEST START");
  await expect(
    page.getByRole("combobox", { name: "Destination place name" }),
  ).toHaveValue("TEST DESTINATION");
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter(
          (element) =>
            element.scrollHeight > element.clientHeight + 1 &&
            ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
        )
        .map((element) => element.className),
    ),
  ).toEqual(["tp-panel-scroll"]);
  await page.getByRole("button", { name: "Back to trip", exact: true }).click();
  await expect(page.locator(".sr-trip-explorer")).toHaveAttribute(
    "data-view",
    "results",
  );
});

test("Journey results fit desktop, tablet and mobile with an independent charger list", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 900],
    [690, 666],
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    const listToggle = page.getByRole("button", {
      name: "Show charger list",
      exact: true,
    });
    if (await listToggle.isVisible()) await listToggle.click();
    const header = await page.locator(".jr-header").boundingBox();
    const panel = await page.locator(".tp-panel").boundingBox();
    expect(header!.width).toBeLessThanOrEqual(width);
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.y + panel!.height).toBeLessThanOrEqual(height);
    expect(
      await page
        .locator(".tp-corridor-list")
        .evaluate((element) => element.clientHeight),
    ).toBeGreaterThan(40);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight + 1,
      ),
    ).toBe(true);
    const mapToggle = page.getByRole("button", {
      name: "Show full map",
      exact: true,
    });
    if (await mapToggle.isVisible()) await mapToggle.click();
    await expect(page.locator(".sr-map[data-route-ready=true]")).toBeVisible();
  }
});

test("Active journey follows GPS, alerts once, pauses and clears tracking on exit", async ({
  page,
}, info) => {
  await setup(page, true, true);
  await page.addInitScript(() => {
    let sequence = 0;
    let watchStarts = 0;
    let clockOffset = 0;
    const realNow = Date.now.bind(Date);
    Date.now = () => realNow() + clockOffset;
    const callbacks = new Map<number, PositionCallback>();
    let latitude = 22;
    let longitude = 73;
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition(success: PositionCallback) {
          watchStarts++;
          callbacks.set(++sequence, success);
          return sequence;
        },
        clearWatch(id: number) {
          callbacks.delete(id);
        },
      },
    });
    (window as any).__ayanGps = {
      count: () => callbacks.size,
      starts: () => watchStarts,
      advance: (milliseconds: number) => {
        clockOffset += milliseconds;
      },
      emit: (lat = latitude, lon = longitude) => {
        latitude = lat;
        longitude = lon;
        for (const callback of callbacks.values())
          callback({
            coords: {
              latitude,
              longitude,
              accuracy: 10,
              heading: null,
              altitude: null,
              altitudeAccuracy: null,
              speed: null,
            },
            timestamp: Date.now(),
          } as GeolocationPosition);
      },
    };
  });
  await page.goto("/app/journeys", { waitUntil: "domcontentloaded" });
  await endpoints(page);
  await page
    .getByRole("button", { name: "Plan my journey", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Start journey", exact: true })
    .click();
  await expect(page.locator(".aj-overlay")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Route overview" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => page.evaluate(() => (window as any).__ayanGps.count()))
    .toBe(1);
  await page.evaluate(() => (window as any).__ayanGps.emit());
  await expect(page.getByText("GPS tracking active")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Route overview" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Follow vehicle" }).click();
  await expect(
    page.getByRole("button", { name: "Follow vehicle" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Route overview" }).click();
  await page.evaluate(() => (window as any).__ayanGps.emit());
  await expect(page.locator(".aj-guidance")).toContainText("TEST ROAD");
  await page.getByRole("button", { name: "Maximize live map" }).click();
  await expect(
    page.getByRole("button", { name: "Minimize live map" }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Minimize live map" }).click();
  await expect(
    page.getByRole("button", { name: "Maximize live map" }),
  ).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".aj-vehicle-marker")).toBeVisible();
  await expect(page.locator(".sr-map[data-route-ready=true]")).toBeVisible();
  expect(
    Number(await page.locator(".sr-map").getAttribute("data-road-segments")),
  ).toBeGreaterThan(0);
  const remainingRoad = page
    .locator(".aj-metrics > div")
    .first()
    .locator("strong");
  const initialRemainingRoad = await remainingRoad.textContent();
  await page.evaluate(() => (window as any).__ayanGps.emit(22, 73.1));
  await expect(remainingRoad).not.toHaveText(initialRemainingRoad ?? "");
  await page.screenshot({
    path: info.outputPath("active-journey-guidance.png"),
  });
  await page.evaluate(() => (window as any).__ayanGps.emit(22, 73.3));
  await expect(page.locator(".aj-alert")).toContainText(
    "Charger ahead: TEST STATION 1",
  );
  await page.evaluate(() => (window as any).__ayanGps.emit(23, 75));
  await expect(page.locator(".aj-status")).toContainText(
    "You appear away from the planned route",
  );
  await expect(page.locator(".aj-guidance")).toContainText(
    "Rejoin the planned route",
  );
  await page.evaluate(() => (window as any).__ayanGps.emit(22, 73.3));
  await expect(page.locator(".aj-guidance")).toContainText("TEST ROAD");
  await page.getByRole("button", { name: "Dismiss journey alert" }).click();
  await page.evaluate(() => (window as any).__ayanGps.emit());
  await expect(page.locator(".aj-alert")).toHaveCount(0);
  await page.evaluate(() => (window as any).__ayanGps.advance(31000));
  await expect(page.locator(".aj-status")).toContainText(
    "Location is outdated",
  );
  const gpsStartsBeforeRetry = await page.evaluate(() =>
    (window as any).__ayanGps.starts(),
  );
  await page.getByRole("button", { name: "Retry GPS", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__ayanGps.starts()))
    .toBe(gpsStartsBeforeRetry + 1);
  await expect(page.getByText("Waiting for location")).toBeVisible();
  await page.evaluate(() => (window as any).__ayanGps.emit());
  await expect(page.getByText("GPS tracking active")).toBeVisible();
  await expect(page.locator(".aj-guidance")).toContainText("TEST ROAD");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__ayanGps.count()))
    .toBe(0);
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__ayanGps.count()))
    .toBe(1);
  await page.getByRole("button", { name: "End journey", exact: true }).click();
  await expect(page.locator(".aj-overlay")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as any).__ayanGps.count()))
    .toBe(0);
});
