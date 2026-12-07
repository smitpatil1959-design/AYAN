import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { compareCosts } from "../../shared/truecost";
import {
  costUser,
  costVehicle,
  costSites,
  costNow,
  costStation,
} from "../fixtures/truecost";
import type { ComparisonInput, ComparisonResult } from "../../shared/truecost";
async function setup(page: Page, missing = false) {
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
  const vehicle = {
    id: costVehicle.id,
    user_id: costUser,
    nickname: costVehicle.name,
    manufacturer: "TEST",
    model: "ONLY",
    specs: { battery_usable_kwh: 50 },
    capabilities: costVehicle.paths,
    is_active: true,
    is_default: true,
  };
  const stored = new Map<
    string,
    {
      id: string;
      name: string;
      input: ComparisonInput;
      snapshot: ComparisonResult;
      created_at: string;
      updated_at: string;
    }
  >();
  let recalculations = 0;
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      p = url.pathname,
      method = request.method();
    let data: unknown = null;
    const calculate = (input: ComparisonInput) => {
      const sites = costSites();
      if (missing) sites[1].tariffs = [];
      return compareCosts(costVehicle, sites, input, costNow);
    };
    if (p === "/api/ev/garage")
      data = {
        vehicles: [vehicle],
        active_vehicle_id: vehicle.id,
        default_vehicle_id: vehicle.id,
        next_offset: null,
      };
    else if (p.startsWith("/api/ev/garage/")) data = vehicle;
    else if (p === "/api/auth/me") data = { id: costUser, roles: ["driver"] };
    else if (p === "/api/stations")
      data = {
        stations: [costStation(1), costStation(2)],
        pagination: { next_offset: null },
      };
    else if (p.startsWith("/api/stations/")) data = costStation(1);
    else if (p === "/api/truecost/calculate")
      data = calculate(request.postDataJSON());
    else if (p === "/api/truecost/comparisons" && method === "GET")
      data = { comparisons: [...stored.values()], next_offset: null };
    else if (p === "/api/truecost/comparisons" && method === "POST") {
      const b = request.postDataJSON(),
        id = "88888888-8888-4888-8888-888888888888",
        snapshot = calculate(b.input);
      stored.set(id, {
        id,
        name: b.name,
        input: snapshot.input,
        snapshot,
        created_at: new Date(costNow).toISOString(),
        updated_at: new Date(costNow).toISOString(),
      });
      data = { id };
    } else if (p.startsWith("/api/truecost/comparisons/")) {
      const id = p.split("/")[4],
        saved = stored.get(id)!;
      if (method === "DELETE") {
        stored.delete(id);
        data = { id };
      } else if (p.endsWith("/recalculate")) {
        recalculations++;
        saved.snapshot = calculate(saved.input);
        data = saved.snapshot;
      } else data = saved;
    }
    await route.fulfill({ json: { data } });
  });
  return { stored, recalculations: () => recalculations };
}
test("TrueCost calculates, hides stale results, saves, views, recalculates and deletes a snapshot", async ({
  page,
}, testInfo) => {
  const fixture = await setup(page);
  await page.goto("/app/compare", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Compare charging costs." }),
  ).toBeVisible();
  await expect(page.locator(".tc-vehicle strong")).toHaveText(
    "SYNTHETIC TEST EV",
  );
  await page.getByRole("button", { name: /SYNTHETIC TEST STATION 1/ }).click();
  await page.getByRole("button", { name: /SYNTHETIC TEST STATION 2/ }).click();
  await page.getByRole("button", { name: "Compare charging costs" }).click();
  await expect(page.locator(".tc-card")).toHaveCount(2);
  await expect(
    page.getByRole("figure", { name: "Estimated charging cost chart in INR" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("truecost.png"),
    fullPage: true,
  });
  await page.getByLabel("Target battery (%)").fill("90");
  await expect(page.locator(".tc-results")).toHaveCount(0);
  await page.getByRole("button", { name: "Compare charging costs" }).click();
  await expect(page.locator(".tc-results")).toBeVisible();
  await page.getByLabel("Comparison name").fill("SYNTHETIC QA ONLY");
  await page
    .getByRole("button", { name: "Save comparison", exact: true })
    .click();
  await expect(
    page.getByText("Comparison saved with a newly calculated snapshot."),
  ).toBeVisible();
  expect(fixture.stored.size).toBe(1);
  await page.getByRole("button", { name: "View snapshot" }).click();
  await expect(
    page.getByText("Saved snapshot: SYNTHETIC QA ONLY"),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Recalculate saved comparison" })
    .click();
  await expect(
    page.getByText(
      "Saved comparison recalculated using current vehicle and tariff records.",
    ),
  ).toBeVisible();
  expect(fixture.recalculations()).toBe(1);
  await page.getByRole("button", { name: "Delete SYNTHETIC QA ONLY" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByText("Comparison deleted.")).toBeVisible();
  expect(fixture.stored.size).toBe(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("TrueCost keeps missing tariffs visible and withholds a cheapest recommendation", async ({
  page,
}) => {
  await setup(page, true);
  await page.goto("/app/compare?station=" + costStation(1).id, {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByText("1 / 5 selected")).toBeVisible();
  await page.getByRole("button", { name: /SYNTHETIC TEST STATION 2/ }).click();
  await page.getByRole("button", { name: "Compare charging costs" }).click();
  await expect(
    page.getByText("Total unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/No cheapest-station recommendation:/),
  ).toBeVisible();
  await expect(
    page.getByText("No unambiguous, currently valid tariff is available."),
  ).toBeVisible();
});
test("TrueCost unauthenticated visitors are routed to sign in", async ({
  page,
}) => {
  await page.goto("/app/compare", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/auth\/sign-in/);
});
