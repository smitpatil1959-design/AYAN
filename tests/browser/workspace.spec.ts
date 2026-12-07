import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { specsSchema } from "../../shared/ev/contracts";
import { tripInput, tripResult } from "../fixtures/saferoute";
import {
  costUser,
  costVehicle,
  costStation,
  costSites,
  costNow,
} from "../fixtures/truecost";
import { compareCosts } from "../../shared/truecost";

// Browser-only fixture transport. No real user, tariff, journey or vehicle is written.
async function setup(page: Page, unknown = false) {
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
  let profile = {
    id: costUser,
    full_name: "Fixture Driver",
    country_code: "IN",
    preferred_language: "en",
    avatar_url: null,
    created_at: "2026-11-18",
    updated_at: "2026-11-18",
  };
  let preferences = {
    user_id: costUser,
    preferred_currency: "INR",
    preferred_distance_unit: "km",
    preferred_energy_unit: "kWh",
    notification_preferences: {
      product_updates: false,
      journey_reminders: false,
    },
  };
  const vehicle = {
    id: costVehicle.id,
    user_id: costUser,
    category_id: "suv",
    nickname: "TEST CITY EV",
    manufacturer: "TEST ONLY",
    model: "City",
    variant: "",
    notes: "",
    model_year: 2026,
    capabilities: costVehicle.paths,
    catalog: null,
    specs: specsSchema.parse(
      unknown
        ? {}
        : {
            battery_usable_kwh: 50,
            battery_nominal_kwh: 55,
            range_km: 300,
            energy_kwh_per_100km: 20,
          },
    ),
    is_active: true,
    is_default: true,
  };
  const id = "88888888-8888-4888-8888-888888888888",
    journey = {
      id,
      name: "TEST MORNING JOURNEY",
      input: tripInput,
      snapshot: tripResult(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  const calls: {
    path: string;
    method: string;
    body: any;
    query: URLSearchParams;
  }[] = [];
  await page.route("**/api/**", async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      p = url.pathname,
      method = req.method(),
      body = req.postData() ? req.postDataJSON() : undefined;
    calls.push({ path: p, method, body, query: url.searchParams });
    let data: unknown = null;
    if (p === "/api/ev/garage")
      data = {
        vehicles: [vehicle],
        active_vehicle_id: vehicle.id,
        default_vehicle_id: vehicle.id,
        next_offset: null,
      };
    else if (p.startsWith("/api/ev/garage/")) data = vehicle;
    else if (p === "/api/profile") {
      if (method === "PATCH") profile = { ...profile, ...body };
      data = profile;
    } else if (p === "/api/preferences") {
      if (method === "PATCH") preferences = { ...preferences, ...body };
      data = preferences;
    } else if (p === "/api/auth/me")
      data = {
        id: costUser,
        email: "fixture@example.invalid",
        roles: ["driver"],
      };
    else if (p === "/api/saferoute/config") data = { configured: true };
    else if (p === "/api/saferoute/journeys")
      data = { journeys: [journey], next_offset: null };
    else if (p === "/api/saferoute/journeys/" + id) data = journey;
    else if (p === "/api/stations")
      data = {
        stations: [costStation(1), costStation(2)],
        pagination: { next_offset: null },
        total_count: 2,
      };
    else if (p === "/api/stations/places")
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
    else if (p === "/api/stations/map")
      data = {
        stations: [costStation(1), costStation(2)],
        pagination: { next_offset: null, scan_limited: false },
      };
    else if (p === "/api/stations/filters")
      data = { provider_configured: true, live_available: false };
    else if (p === "/api/stations/operators") data = [];
    else if (p === "/api/stations/coverage/india")
      data = {
        imported: 0,
        next_after: null,
        complete: true,
        checked_at: new Date().toISOString(),
        message: "SYNTHETIC FIXTURE ONLY",
      };
    else if (p.startsWith("/api/stations/")) data = costStation(1);
    else if (p === "/api/truecost/comparisons")
      data = { comparisons: [], next_offset: null };
    else if (p === "/api/truecost/calculate")
      data = compareCosts(costVehicle, costSites(), body, costNow);
    await r.fulfill({ json: { data } });
  });
  return { calls, profile: () => profile, preferences: () => preferences };
}

test("Personal home uses the selected EV, keeps the palette and sends an explicit city search to discovery", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const fixture = await setup(page);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Good to see you, Fixture." }),
  ).toBeVisible();
  await expect(page.locator(".ws2-vehicle-heading h2")).toHaveText(
    "TEST CITY EV",
  );
  await expect(page.locator(".ws2-vehicle-facts")).toContainText("50 kWh");
  await expect(page.locator(".ws2-task-card")).toHaveCount(3);
  await expect(
    page.getByText("TEST MORNING JOURNEY", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-workspace-view",
    "overview",
  );
  expect(
    await page
      .locator(".workspace")
      .evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain("linear-gradient");
  await page.screenshot({
    path: info.outputPath("dashboard.png"),
    fullPage: true,
  });
  await page
    .getByLabel("Where would you like to charge?", { exact: true })
    .fill("Vadodara");
  await page
    .getByRole("button", { name: "Find chargers from dashboard" })
    .click();
  await expect(page).toHaveURL(/app\/chargers\?q=Vadodara/);
  await expect(
    page.getByRole("heading", { name: "Find your next charge." }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByRole("combobox", {
      name: "Search a city or town in India",
      exact: true,
    }),
  ).toHaveValue("Vadodara");
  expect(errors).toEqual([]);
  await expect
    .poll(() =>
      fixture.calls
        .filter((c) => c.path === "/api/stations")
        .at(-1)
        ?.query.get("place_id"),
    )
    .toBe("N:1");
});

test("Dashboard saved journey opens the exact owned snapshot in SafeRoute", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: /TEST MORNING JOURNEY/ }).click();
  await expect(page).toHaveURL(/app\/journeys\?journey=/);
  await expect(page.locator(".jr-readiness")).toContainText("Saved estimate");
  await page.getByRole("tab", { name: "Save", exact: true }).click();
  await expect(page.getByLabel("Journey name", { exact: true })).toHaveValue(
    "TEST MORNING JOURNEY",
  );
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await expect(page.getByLabel("Start place name")).toHaveValue("TEST START");
  await expect(page.locator(".sr-map[data-route-ready=true]")).toBeVisible();
});

test("Top navigation, account menu focus and Escape work across the redesigned pages", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Good to see you, Fixture." }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Driver workspace" });
  await expect(nav.getByRole("link")).toHaveCount(6);
  const toggle = page.getByRole("button", { name: "Open account menu" });
  await toggle.click();
  const account = page.getByRole("dialog", { name: "Your AYAN account" });
  await expect(account).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page
    .getByRole("link", { name: "Account Settings", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Account settings." }),
  ).toBeVisible();
  await toggle.click();
  await account
    .getByRole("link", { name: "Account Settings", exact: true })
    .click();
  await expect(account).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
  await toggle.click();
  await account.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/auth\/sign-in/);
});

test("Profile and display preferences still persist through the real client requests", async ({
  page,
}, info) => {
  const fixture = await setup(page);
  await page.goto("/app/settings", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    "Fixture Driver",
  );
  await page.getByLabel("Full name", { exact: true }).fill("Updated Driver");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  expect(fixture.profile().full_name).toBe("Updated Driver");
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page
    .getByRole("combobox", { name: "Distance", exact: true })
    .selectOption("mi");
  await page
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await expect(
    page.getByText("Preferences saved.", { exact: true }),
  ).toBeVisible();
  expect(fixture.preferences().preferred_currency).toBe("USD");
  expect(fixture.preferences().preferred_distance_unit).toBe("mi");
  await page.screenshot({
    path: info.outputPath("settings.png"),
    fullPage: true,
  });
});

test("Settings sections keep unsaved form values and expose account security", async ({
  page,
}) => {
  const fixture = await setup(page);
  await page.goto("/app/settings", { waitUntil: "domcontentloaded" });
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Unsaved profile draft");
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page.getByRole("button", { name: "Security", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Reset my password" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    "Unsaved profile draft",
  );
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("USD");
  expect(fixture.profile().full_name).toBe("Fixture Driver");
  expect(fixture.preferences().preferred_currency).toBe("INR");
});

for (const width of [390, 820, 1440]) {
  test(`Workspace pages fit ${width}px and preserve missing information`, async ({
    page,
  }, info) => {
    test.setTimeout(180000);
    await setup(page, true);
    await page.setViewportSize({ width, height: 1000 });
    for (const path of [
      "/app",
      "/app/garage",
      "/app/compare",
      "/app/journeys",
      "/app/settings",
      "/app/chargers",
      "/app/journeyproof",
    ]) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".ws-page-content h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${path} at ${width}px`,
      ).toBe(true);
    }
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".ws2-vehicle-facts")).toContainText(
      "Not provided",
    );
    await expect(page.locator(".ws2-vehicle-facts")).not.toContainText(
      "50 kWh",
    );
  });
}

test("One AYAN palette follows every page and reduced motion disables decorative animation", async ({
  page,
}) => {
  test.setTimeout(180000);
  await setup(page, true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [path, view] of [
    ["/app", "overview"],
    ["/app/garage", "garage"],
    ["/app/chargers", "chargers"],
    ["/app/compare", "compare"],
    ["/app/journeys", "journeys"],
    ["/app/journeyproof", "readiness"],
    ["/app/settings", "settings"],
  ]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".workspace")).toHaveAttribute(
      "data-workspace-view",
      view,
    );
    const palette = await page.locator(".workspace").evaluate((el) => {
      const style = getComputedStyle(el);
      return [
        "--ws-accent",
        "--ws-heather",
        "--ws-hero-start",
        "--ws-hero-end",
      ].map((name) => style.getPropertyValue(name).trim());
    });
    expect(palette).toEqual(["#262a33", "#cfc8bc", "#343841", "#262a33"]);
    const artwork = page.locator(".ws3-page-art");
    if (["chargers", "journeys"].includes(view))
      await expect(artwork).toHaveCount(0);
    else {
      await expect(artwork).toHaveAttribute("aria-hidden", "true");
      await expect(page.locator(".ws3-art-orbit")).toHaveCSS(
        "animation-name",
        "none",
      );
    }
    await expect(page.locator(".ws3-ambient--one")).toHaveCSS(
      "animation-name",
      "none",
    );
  }
  expect(
    await page
      .locator(".ws-page-intro h1")
      .evaluate((el) => getComputedStyle(el).fontFamily),
  ).toContain("AYAN Display");
});

test("Charger search aligns its icon and keeps search and GPS controls within the viewport", async ({
  page,
}) => {
  const fixture = await setup(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/chargers", { waitUntil: "domcontentloaded" });
  const search = page.locator(".ce-search-dock");
  await expect(
    search.getByRole("button", { name: "Find chargers", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Use my location", exact: true }),
  ).toBeVisible();
  for (const width of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const geometry = await search.evaluate((el) => {
      const panel = el.getBoundingClientRect(),
        input = el.querySelector("input")!.getBoundingClientRect(),
        icon = el.querySelector("form > svg")!.getBoundingClientRect();
      return {
        aligned:
          Math.abs(icon.y + icon.height / 2 - input.y - input.height / 2) < 2,
        iconBeforeInput: icon.right <= input.left,
        contained: Array.from(el.querySelectorAll("label,input,button")).every(
          (control) => {
            const box = control.getBoundingClientRect();
            return (
              box.left >= panel.left &&
              box.right <= panel.right &&
              box.top >= panel.top &&
              box.bottom <= panel.bottom
            );
          },
        ),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    expect(geometry, `Search geometry at ${width}px`).toEqual({
      aligned: true,
      iconBeforeInput: true,
      contained: true,
      overflow: false,
    });
    const gps = await page
      .getByRole("button", { name: "Use my location", exact: true })
      .boundingBox();
    expect(gps).not.toBeNull();
    expect(gps!.x).toBeGreaterThanOrEqual(0);
    expect(gps!.x + gps!.width).toBeLessThanOrEqual(width);
    expect(gps!.y).toBeGreaterThanOrEqual(0);
    expect(gps!.y + gps!.height).toBeLessThanOrEqual(1000);
  }
  await search
    .getByRole("combobox", {
      name: "Search a city or town in India",
      exact: true,
    })
    .fill("Vadodara");
  await search
    .getByRole("button", { name: "Find chargers", exact: true })
    .click();
  await expect
    .poll(() =>
      fixture.calls
        .filter((c) => c.path === "/api/stations")
        .at(-1)
        ?.query.get("place_id"),
    )
    .toBe("N:1");
});
