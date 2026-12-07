import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readiness } from "../../shared/stations";
import type { Station } from "../../shared/stations";
import { wired } from "../fixtures/ev";
import { indiaStationReference } from "../../shared/network-coverage";
const uid = "11111111-1111-4111-8111-111111111111",
  v1 = "22222222-2222-4222-8222-222222222222",
  v2 = "44444444-4444-4444-8444-444444444444";
function fixture(i = 0): Station {
  return {
    id: "33333333-3333-4333-8333-" + String(i + 1).padStart(12, "0"),
    name: "SYNTHETIC TEST LOCATION " + (i + 1),
    latitude: 22.3 + i * 0.001,
    longitude: 73.18 + i * 0.001,
    city: "Fixture City",
    address: "Test address",
    country_code: "IN",
    operator_name: "TEST OPERATOR",
    access: "public",
    source_updated_at: new Date().toISOString(),
    imported_at: new Date().toISOString(),
    source_url: "https://example.invalid/test-source",
    attribution: "SYNTHETIC FIXTURE ONLY",
    instructions: null,
    opening_hours: null,
    payment_methods: null,
    required_app: null,
    connectors: [
      {
        id: "connector-" + i,
        interface_id: "type2",
        mode: "AC",
        power_kw: 22,
        capability: wired(),
        status: "UNKNOWN",
        observed_at: null,
        live_authorized: false,
        logical_aggregate: true,
      },
    ],
  };
}
async function setup(page: Page, authenticated = false, count = 1) {
  const rows = Array.from({ length: count }, (_, i) => fixture(i)),
    saved = new Set<string>();
  let active = v1;
  const queries: URLSearchParams[] = [];
  const mapQueries: URLSearchParams[] = [];
  if (authenticated)
    await page.addInitScript(
      ({ uid }) => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        localStorage.setItem(
          "sb-qa-fixture-auth-token",
          JSON.stringify({
            access_token:
              "eyJhbGciOiJIUzI1NiJ9." +
              btoa(JSON.stringify({ sub: uid, exp })) +
              ".test_fixture_only",
            refresh_token: "test_fixture_only",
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
      { uid },
    );
  await page.route("https://tiles.openfreemap.org/**", (r) =>
    r.fulfill({
      json: {
        version: 8,
        glyphs: "https://example.invalid/fonts/{fontstack}/{range}.pbf",
        sources: {},
        layers: [
          {
            id: "background",
            type: "background",
            paint: { "background-color": "#e6e5da" },
          },
        ],
      },
    }),
  );
  await page.route("https://qa-fixture.supabase.co/**", (r) =>
    r.fulfill({ json: { id: uid, email: "fixture@example.invalid" } }),
  );
  const vehicle = (id: string) => ({
    id,
    user_id: uid,
    catalog_variant_id: null,
    category_id: "scooter",
    manufacturer: "TEST ONLY",
    model: id === v1 ? "Fixture EV" : "Other Fixture",
    variant: "",
    nickname: id === v1 ? "Fixture EV" : "Other Fixture",
    model_year: null,
    notes: "",
    specs: {},
    capabilities: [wired({ interface_id: id === v1 ? "type2" : "type1" })],
    has_custom_capabilities: true,
    is_active: id === active,
    is_default: id === v1,
    catalog: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    let data: unknown = null;
    if (path === "/api/stations/filters")
      data = { provider_configured: true, live_available: false };
    else if (path === "/api/stations/operators")
      data = [
        { id: "55555555-5555-4555-8555-555555555555", name: "TEST OPERATOR" },
      ];
    else if (path === "/api/stations/coverage/india")
      data = {
        imported: 0,
        next_after: null,
        complete: true,
        checked_at: new Date().toISOString(),
        message: "SYNTHETIC FIXTURE ONLY",
      };
    else if (path === "/api/stations/places")
      data = [
        {
          id: "N:1",
          name: url.searchParams.get("q") || "Fixture City",
          district: "",
          state: "Gujarat",
          lat: 22.3,
          lon: 73.18,
        },
      ];
    else if (path === "/api/stations/map") {
      mapQueries.push(url.searchParams);
      const matches = rows.filter(
        (s) =>
          (url.searchParams.get("favorites") !== "true" || saved.has(s.id)) &&
          url.searchParams.get("mode") !== "DC",
      );
      data = {
        stations: matches.map(({ id, name, latitude, longitude }) => ({
          id,
          name,
          latitude,
          longitude,
        })),
        pagination: { next_offset: null, scan_limited: false },
      };
    } else if (path === "/api/ev/garage")
      data = {
        vehicles: [vehicle(v1), vehicle(v2)],
        active_vehicle_id: active,
        default_vehicle_id: v1,
        next_offset: null,
      };
    else if (path.startsWith("/api/ev/garage/")) {
      const id = path.split("/")[4];
      if (path.endsWith("/active") && req.method() === "PATCH") {
        active = id;
        data = { id };
      } else data = vehicle(id);
    } else if (path === "/api/auth/me")
      data = { id: uid, email: "fixture@example.invalid", roles: ["driver"] };
    else if (path === "/api/stations") {
      queries.push(url.searchParams);
      let matches = rows.filter(
        (s) => url.searchParams.get("favorites") !== "true" || saved.has(s.id),
      );
      if (
        url.searchParams.get("mode") === "DC" ||
        url.searchParams.get("connector") === "ccs2"
      )
        matches = [];
      const offset = Number(url.searchParams.get("offset") ?? 0),
        limit = Number(url.searchParams.get("limit") ?? 25);
      data = {
        stations: matches.slice(offset, offset + limit).map((s) => ({
          ...s,
          is_favorite: saved.has(s.id),
          ...(authenticated
            ? {
                assessment: readiness(
                  [
                    wired({
                      interface_id: active === v1 ? "type2" : "type1",
                    }),
                  ],
                  s,
                ),
              }
            : {}),
        })),
        pagination: {
          next_offset: offset + limit < matches.length ? offset + limit : null,
          scanned: matches.length,
          scan_limited: false,
          sort_scope: "all_filtered_records",
        },
      };
    } else if (path.startsWith("/api/stations/")) {
      const id = path.split("/")[3],
        s = rows.find((s) => s.id === id)!;
      data = path.endsWith("/readiness")
        ? readiness(
            [
              wired({
                interface_id:
                  url.searchParams.get("vehicle_id") === v1 ? "type2" : "type1",
              }),
            ],
            s,
          )
        : { ...s, is_favorite: saved.has(s.id) };
    } else if (path === "/api/favorites/stations" && req.method() === "POST") {
      const b = req.postDataJSON();
      saved.add(b.station_id);
      data = b;
    } else if (
      path.startsWith("/api/favorites/stations/") &&
      req.method() === "DELETE"
    ) {
      const id = path.split("/")[4];
      saved.delete(id);
      data = { station_id: id };
    }
    await route.fulfill({ json: { data } });
  });
  return { queries, mapQueries, rows, saved };
}
async function openResults(page: Page) {
  await expect(page.locator(".ce-results-header")).toBeVisible();
  const toggle = page.getByRole("button", {
    name: "Show charging locations",
    exact: true,
  });
  if (await toggle.isVisible()) await toggle.click();
}
test("data coverage separates directory records from live connectors and expires readings without a fresh feed", async ({
  page,
}) => {
  test.setTimeout(120000);
  await setup(page, false, 1);
  const at = new Date("2026-12-03T12:00:00.000Z");
  await page.clock.install({ time: at });
  await page.route("**/api/stations/coverage", (r) =>
    r.fulfill({
      json: {
        data: {
          country: "IN",
          checked_at: at.toISOString(),
          imported_location_records: 2014,
          direct_operator_location_records: 1,
          reference: indiaStationReference,
          availability: {
            provider: "VDYUT",
            reporting_connectors: 4,
            available_connectors: 2,
            snapshot_at: at.toISOString(),
            expires_at: new Date(at.getTime() + 120000).toISOString(),
          },
        },
      },
    }),
  );
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await openResults(page);
  const button = page.getByRole("button", {
    name: "Data coverage",
    exact: true,
  });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Data coverage" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog
      .locator(".nc-counts > div")
      .filter({ hasText: "Imported location records" })
      .locator("dd"),
  ).toHaveText("2,014");
  await expect(
    dialog
      .locator(".nc-counts > div")
      .filter({ hasText: "Connectors reporting available" })
      .locator("dd"),
  ).toHaveText("2");
  await expect(
    dialog.getByText("52,718 installed stations", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText(/Government reference · 29 July 2026/),
  ).toBeVisible();
  const geometry = await dialog.evaluate((el) => ({
    left: el.getBoundingClientRect().left,
    right: el.getBoundingClientRect().right,
    width: innerWidth,
  }));
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.width);
  await page.clock.fastForward(121000);
  await expect(
    dialog
      .locator(".nc-counts > div")
      .filter({ hasText: "Connectors reporting available" })
      .locator("dd"),
  ).toHaveText("Unknown");
  await expect(
    dialog
      .locator(".nc-counts > div")
      .filter({ hasText: "Recent connector readings" })
      .locator("dd"),
  ).toHaveText("0");
  await expect(dialog.getByText(/Availability is unknown/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("national markers pass 10,000 with paced country cursors and ignore routine operator status refreshes", async ({
  page,
}) => {
  test.setTimeout(180000);
  await setup(page, false, 0);
  await page.clock.install();
  const pins = Array.from({ length: 10527 }, (_, i) => ({
    id: `77777777-7777-4777-8777-${String(i + 1).padStart(12, "0")}`,
    name: `SYNTHETIC BROWSER SCALE FIXTURE ${i + 1}`,
    latitude: 22.3 + (i % 100) / 1000,
    longitude: 73.18,
  }));
  const calls: URLSearchParams[] = [];
  await page.route("**/api/stations/map?**", (r) => {
    const p = new URL(r.request().url()).searchParams;
    calls.push(p);
    const after = p.get("after_id"),
      start = after ? pins.findIndex((v) => v.id === after) + 1 : 0;
    const rows = pins.slice(start, start + 900);
    return r.fulfill({
      json: {
        data: {
          stations: rows,
          pagination: {
            next_offset: null,
            next_cursor:
              start + rows.length < pins.length ? rows.at(-1)!.id : null,
            scan_limited: false,
          },
        },
      },
    });
  });
  await page.route("**/api/stations?**", (r) =>
    r.fulfill({
      json: {
        data: {
          stations: [],
          pagination: {
            next_offset: null,
            scanned: 0,
            scan_limited: false,
            sort_scope: "all_filtered_records",
          },
          operator_feed: {
            state: "updated",
            checked_at: new Date().toISOString(),
          },
        },
      },
    }),
  );
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".ce-map-heading small")).toHaveText(
    "10,527 mapped locations",
    { timeout: 90000 },
  );
  expect(calls.length).toBeGreaterThanOrEqual(12);
  expect(
    calls.every((p) => p.get("pagination") === "cursor" && !p.has("offset")),
  ).toBe(true);
  const loaded = calls.length;
  await page.clock.fastForward(61000);
  await page.clock.runFor(500);
  expect(calls.length).toBe(loaded);
});
test("new city source locations reach the map when the initial marker request finishes before the import", async ({
  page,
}) => {
  await setup(page, false, 0);
  const pin = fixture();
  let imported = false;
  let firstRead: () => void;
  const read = new Promise<void>((resolve) => {
    firstRead = resolve;
  });
  await page.route("**/api/stations/map?**", async (r) => {
    const p = new URL(r.request().url()).searchParams;
    if (p.has("lat") && !imported) firstRead();
    return r.fulfill({
      json: {
        data: {
          stations: imported
            ? [
                {
                  id: pin.id,
                  name: pin.name,
                  latitude: pin.latitude,
                  longitude: pin.longitude,
                },
              ]
            : [],
          pagination: {
            next_offset: null,
            next_cursor: null,
            scan_limited: false,
          },
        },
      },
    });
  });
  await page.route("**/api/stations?**", async (r) => {
    const p = new URL(r.request().url()).searchParams;
    if (p.has("lat")) {
      await read;
      await new Promise((resolve) => setTimeout(resolve, 100));
      imported = true;
    }
    return r.fulfill({
      json: {
        data: {
          stations: imported ? [pin] : [],
          pagination: {
            next_offset: null,
            scanned: imported ? 1 : 0,
            scan_limited: false,
            sort_scope: "all_filtered_records",
          },
          ...(imported
            ? {
                coverage: {
                  state: "updated",
                  checked_at: "2026-12-03T12:00:00.000Z",
                  message: "SYNTHETIC TEST ONLY",
                },
              }
            : {}),
        },
      },
    });
  });
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("combobox", { name: "Search a city or town in India" })
    .fill("Vadodara");
  await page
    .getByRole("button", { name: "Find chargers", exact: true })
    .click();
  await expect(page.locator(".ce-map-heading small")).toHaveText(
    "1 mapped locations",
  );
});
test("city submit uses internal geography and keeps coordinates out of driver controls", async ({
  page,
}) => {
  const state = await setup(page, false, 0);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("combobox", { name: "Search a city or town in India" })
    .fill("Vadodara");
  await page
    .getByRole("button", { name: "Find chargers", exact: true })
    .click();
  await expect.poll(() => state.queries.at(-1)?.get("lat")).toBe("22.3");
  expect(state.queries.at(-1)?.get("q")).toBe("");
  await expect(
    page.getByRole("heading", { name: /look a little further/ }),
  ).toBeVisible();
  await expect(page.getByLabel("Latitude", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "DC", exact: true }).click();
  await expect.poll(() => state.queries.at(-1)?.get("mode")).toBe("DC");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Plug type", exact: true })
    .selectOption("ccs2");
  await expect.poll(() => state.queries.at(-1)?.get("connector")).toBe("ccs2");
});
test("station details preserve source evidence and open directions without asserting live status", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await openResults(page);
  await expect(
    page.getByText("Live status not confirmed", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Directions to SYNTHETIC TEST LOCATION 1" }),
  ).toHaveAttribute("href", /destination=22.3,73.18/);
  await page
    .getByRole("button", { name: "Station details", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: "SYNTHETIC TEST LOCATION 1",
      exact: true,
    }),
  ).toBeVisible();
  await dialog
    .getByText("Data source & update history", { exact: true })
    .click();
  await expect(
    dialog.getByRole("link", { name: "View original directory record" }),
  ).toHaveAttribute("href", "https://example.invalid/test-source");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});

test("station detail overview shows sourced equipment and contact while keeping directory status separate from live availability", async ({
  page,
}) => {
  await setup(page);
  const data = {
    ...fixture(),
    source_contact_phone: "+1 202-555-0123",
    source_reported_status: "Operational",
    source_access_note: "Public - Membership Required",
    source_price_note: "TEST price note; confirm current rate",
    source_checked_at: new Date().toISOString(),
    source_refresh_state: "updated",
    source_equipment: [
      {
        id: "test-connection",
        label: "CCS2",
        mode: "DC",
        power_kw: 60,
        quantity: 2,
        reported_status: "Operational",
      },
    ],
  };
  await page.route("**/api/stations/*/source", (route) =>
    route.fulfill({ json: { data } }),
  );
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await openResults(page);
  await page
    .getByRole("button", { name: "Station details", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("CCS2 · 60 kW", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("Live availability not connected", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Call station", exact: true }),
  ).toHaveAttribute("href", "tel:+12025550123");
  await expect(
    dialog.getByText("Public - Membership Required", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
test("favorites persist across reload and remain filterable in the results sheet", async ({
  page,
}) => {
  const state = await setup(page, true);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await openResults(page);
  await page
    .getByRole("button", {
      name: "Save favorite SYNTHETIC TEST LOCATION 1",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Remove favorite SYNTHETIC TEST LOCATION 1",
      exact: true,
    }),
  ).toBeVisible();
  expect(state.saved.size).toBe(1);
  await page.reload();
  await openResults(page);
  await page
    .getByRole("button", { name: "Show saved stations", exact: true })
    .click();
  await expect.poll(() => state.queries.at(-1)?.get("favorites")).toBe("true");
  await page
    .getByRole("button", {
      name: "Remove favorite SYNTHETIC TEST LOCATION 1",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Save a location to find it here."),
  ).toBeVisible();
  expect(state.saved.size).toBe(0);
});
test("selected EV switches through shared Garage state", async ({ page }) => {
  const state = await setup(page, true);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await openResults(page);
  await page.getByLabel("Selected EV", { exact: true }).selectOption(v2);
  await expect.poll(() => state.queries.at(-1)?.get("vehicle_id")).toBe(v2);
});
test("denied location access leaves city search usable", async ({ page }) => {
  await setup(page, false, 0);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (
          _success: unknown,
          error: (failure: { code: number }) => void,
        ) => error({ code: 1 }),
      },
    }),
  );
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: "Use my location", exact: true })
    .click();
  await openResults(page);
  await expect(
    page.getByRole("status").filter({ hasText: "Location access was denied" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Search a city or town in India" })
    .fill("Surat");
  await page
    .getByRole("button", { name: "Find chargers", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Surat", exact: true }),
  ).toBeVisible();
});
test("map marker loading is independent of the paginated list and advanced filters survive pagination", async ({
  page,
}) => {
  const state = await setup(page, false, 30);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await openResults(page);
  await expect(page.locator(".ce-station")).toHaveCount(25);
  await expect(page.locator(".ce-map-heading")).toContainText(
    "30 mapped locations",
  );
  expect(state.mapQueries.length).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".ce-station")).toHaveCount(5);
  await expect(page.locator(".ce-map-heading")).toContainText(
    "30 mapped locations",
  );
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Access", exact: true })
    .selectOption("public");
  await page.getByLabel("Minimum kW", { exact: true }).fill("7");
  await expect.poll(() => state.queries.at(-1)?.get("min_power")).toBe("7");
  expect(state.queries.at(-1)?.get("access")).toBe("public");
});
test("full map and results sheet fit phone, tablet and desktop", async ({
  page,
}, testInfo) => {
  await setup(page);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  for (const [width, height] of [
    [320, 900],
    [768, 900],
    [1440, 900],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await openResults(page);
    await expect(
      page.getByRole("heading", {
        name: "SYNTHETIC TEST LOCATION 1",
        exact: true,
      }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    const map = await page.locator(".ce-map-stage").boundingBox();
    expect(map?.height).toBeGreaterThan(height * 0.8);
    const results = await page.locator(".ce-results-sheet").boundingBox();
    expect(results!.y + results!.height).toBeLessThanOrEqual(height);
  }
  await page.screenshot({
    path: testInfo.outputPath("map-first-chargeready.png"),
    fullPage: true,
  });
});
test("interactive city map renders and search-this-area retains the map workflow", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("combobox", { name: "Search a city or town in India" })
    .fill("Vadodara");
  await page
    .getByRole("button", { name: "Find chargers", exact: true })
    .click();
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  await expect(page.locator(".cr-map[data-map-ready=true]")).toBeVisible();
  const toggle = page.getByRole("button", {
    name: "Show more map",
    exact: true,
  });
  if (await toggle.isVisible()) await toggle.click();
  await page
    .getByRole("button", { name: "Search this area", exact: true })
    .click();
  await expect.poll(() => state.queries.at(-1)?.has("west")).toBe(true);
  await expect(
    page.getByRole("heading", { name: "This map area", exact: true }),
  ).toBeVisible();
});

test("operator status and prices are shown with source attribution and expire offline", async ({
  page,
}) => {
  const now = Date.now(),
    station = fixture(),
    connectorId = "77777777-7777-4777-8777-777777777777";
  station.connectors[0] = {
    ...station.connectors[0],
    id: connectorId,
    interface_id: "ccs2",
    mode: "DC",
    power_kw: 160,
    status: "AVAILABLE",
    observed_at: new Date(now - 1000).toISOString(),
    live_authorized: true,
    status_ttl_seconds: 120,
    logical_aggregate: false,
  };
  station.operator_feed = {
    provider: "vdyut",
    snapshot_at: new Date(now - 1000).toISOString(),
    tariffs_checked_at: new Date(now - 1000).toISOString(),
    statuses: [
      {
        connector_id: connectorId,
        status: "AVAILABLE",
        changed_at: new Date(now - 86400000).toISOString(),
      },
    ],
    prices: [
      {
        connector_id: connectorId,
        tariff_id: "SYNTHETIC-INR",
        energy_per_kwh: "22",
        tax_percent: "18",
        verified_at: new Date(now - 1000).toISOString(),
        valid_until: new Date(now + 300000).toISOString(),
        source_updated_at: new Date(now - 86400000).toISOString(),
      },
    ],
  };
  await page.clock.install({ time: now });
  await setup(page);
  for (const suffix of ["", "/source"])
    await page.route(`**/api/stations/${station.id}${suffix}`, (route) =>
      route.fulfill({ json: { data: station } }),
    );
  await page.goto(`/discover?station=${station.id}`, {
    waitUntil: "domcontentloaded",
  });
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "VDYUT operator feed", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("Connector 1: ₹25.96/kWh including GST", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("Live availability reported", { exact: true }),
  ).toBeVisible();
  await page.clock.fastForward(121000);
  await expect(
    dialog.getByText("Live update unavailable or expired", { exact: true }),
  ).toBeVisible();
  await page.clock.fastForward(181000);
  await expect(
    dialog.getByText("Connector 1: price update expired", { exact: true }),
  ).toBeVisible();
});
