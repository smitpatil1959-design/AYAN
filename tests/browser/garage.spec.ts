import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { GarageVehicle } from "../../shared/ev/contracts";
import { specsSchema } from "../../shared/ev/contracts";
import { garageModels, setupReference } from "../../shared/ev/garageSetup";
import { applyManufacturerSpecification } from "../../shared/ev/manufacturerSpecifications";
const uid = "11111111-1111-4111-8111-111111111111";
// Every backend/auth request is intercepted; synthetic accounts never reach hosted Supabase.
async function setup(page: Page, authenticated = true) {
  let vehicles: GarageVehicle[] = [];
  let active: string | null = null,
    defaultId: string | null = null;
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  if (authenticated)
    await page.addInitScript(
      ({ uid }) => {
        const payload = { sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 };
        localStorage.setItem(
          "sb-qa-fixture-auth-token",
          JSON.stringify({
            access_token: `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify(payload))}.test_fixture_only`,
            refresh_token: "test_fixture_only",
            expires_at: payload.exp,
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
  await page.route("https://qa-fixture.supabase.co/**", (route) =>
    route.fulfill({ json: { id: uid, email: "fixture@example.invalid" } }),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname,
      method = request.method();
    let data: unknown = null,
      status = 200;
    if (path === "/api/auth/me")
      data = { id: uid, email: "fixture@example.invalid", roles: ["driver"] };
    else if (path === "/api/profile")
      data = {
        id: uid,
        full_name: "Fixture User",
        country_code: "IN",
        preferred_language: "en",
        avatar_url: null,
      };
    else if (path === "/api/preferences")
      data = {
        user_id: uid,
        preferred_currency: "INR",
        preferred_distance_unit: "km",
        preferred_energy_unit: "kWh",
        notification_preferences: {
          product_updates: false,
          journey_reminders: false,
        },
      };
    else if (path.startsWith("/api/ev/catalog/")) data = [];
    else if (path === "/api/ev/garage" && method === "GET")
      data = {
        vehicles: vehicles.map((v) => ({
          ...v,
          is_active: v.id === active,
          is_default: v.id === defaultId,
        })),
        active_vehicle_id: active,
        default_vehicle_id: defaultId,
        next_offset: null,
      };
    else if (path === "/api/ev/garage/setup" && method === "POST") {
      const body = request.postDataJSON(),
        model = garageModels.find((m) => m.id === body.model_id)!;
      const ref = setupReference(model, body.version_id),
        id = crypto.randomUUID();
      writes.push({ path, body });
      vehicles.push({
        id,
        user_id: uid,
        manufacturer: model.manufacturer,
        model: model.model,
        category_id: model.category_id,
        nickname: body.nickname,
        model_year: body.model_year,
        variant: ref?.version ?? "",
        notes: "",
        specs: ref
          ? applyManufacturerSpecification(specsSchema.parse({}), ref)
          : specsSchema.parse({}),
        capabilities: [],
        catalog_variant_id: null,
        catalog: null,
        is_active: !active,
        is_default: !defaultId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      active ??= id;
      defaultId ??= id;
      data = { id };
      status = 201;
    } else if (path.startsWith("/api/ev/garage/")) {
      const [, , , , id, action] = path.split("/"),
        vehicle = vehicles.find((v) => v.id === id);
      if (!vehicle) status = 404;
      else if (method === "DELETE") {
        vehicles = vehicles.filter((v) => v.id !== id);
        if (active === id) active = null;
        if (defaultId === id) defaultId = null;
        data = { id };
      } else if (method === "PATCH" && action === "active") {
        active = id;
        data = { id };
      } else if (method === "PATCH" && action === "default") {
        defaultId = id;
        data = { id };
      } else if (method === "PATCH" && action === "setup") {
        const body = request.postDataJSON(),
          ref = setupReference(vehicle, body.version_id);
        writes.push({ path, body });
        Object.assign(vehicle, {
          nickname: body.nickname,
          model_year: body.model_year,
          ...(ref
            ? { specs: applyManufacturerSpecification(vehicle.specs, ref) }
            : {}),
          updated_at: new Date().toISOString(),
        });
        data = { id };
      } else
        data = {
          ...vehicle,
          is_active: id === active,
          is_default: id === defaultId,
        };
    } else status = 404;
    await route.fulfill({
      status,
      json:
        status >= 400
          ? {
              error: {
                code: "NOT_FOUND",
                message: "Fixture endpoint unavailable",
              },
            }
          : { data },
    });
  });
  return { writes };
}
async function add(
  page: Page,
  nickname = "My daily EV",
  model = "tata-nexon-ev",
  version = "reference:tata-nexon-45-mr45-brochure",
) {
  const identity = garageModels.find((m) => m.id === model)!;
  await page.goto("/app/garage/new", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("combobox", { name: "Brand", exact: true })
    .selectOption(identity.manufacturer);
  await page
    .getByRole("combobox", { name: "Model", exact: true })
    .selectOption(model);
  await page
    .getByRole("combobox", { name: "Model year", exact: true })
    .selectOption("2026");
  await page
    .getByRole("combobox", { name: "Version", exact: true })
    .selectOption(version);
  await page.getByLabel("Nickname", { exact: false }).fill(nickname);
  await page
    .getByRole("button", { name: "Add to my garage", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: nickname, exact: true }),
  ).toBeVisible();
}

test("only five familiar fields, automatic manufacturer preview, save and reload", async ({
  page,
}) => {
  const { writes } = await setup(page);
  await page.goto("/app/garage", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("link", { name: "Add your first EV", exact: true })
    .click();
  await expect(page.locator(".sg-fields input,.sg-fields select")).toHaveCount(
    5,
  );
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
  await expect(
    page.getByText("Minimum voltage (V)", { exact: true }),
  ).toHaveCount(0);
  await add(page);
  await expect(page.locator(".sg-details .sg-metrics")).toContainText("45");
  await expect(page.locator(".sg-details .sg-metrics")).toContainText("489");
  await expect(page.locator(".sg-details")).toContainText("CCS2");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "My daily EV", exact: true }),
  ).toBeVisible();
  expect(Object.keys(writes[0].body).sort()).toEqual([
    "model_id",
    "model_year",
    "nickname",
    "version_id",
  ]);
  await page.goto("/app/garage", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".uf-vehicle-card .uf-card-specs")).toContainText(
    "489 km",
  );
});

test("simple edit changes nickname and pack, and active/default switching and deletion remain available", async ({
  page,
}) => {
  await setup(page);
  await add(page);
  const firstUrl = page.url();
  await page.getByRole("button", { name: "Edit vehicle", exact: true }).click();
  await expect(page.locator(".sg-fields input,.sg-fields select")).toHaveCount(
    5,
  );
  await page
    .getByRole("combobox", { name: "Version", exact: true })
    .selectOption("reference:tata-nexon-30-mr45-brochure");
  await page.getByLabel("Nickname", { exact: false }).fill("City EV");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator(".sg-details .sg-metrics")).toContainText("275");
  await add(
    page,
    "My scooter",
    "tvs-iqube",
    "reference:tvs-iqube-31-comparison",
  );
  await page.getByRole("button", { name: "Use this EV", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Active EV", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Make default", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Default EV", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Remove vehicle", exact: true })
    .click();
  await page.getByRole("button", { name: "Keep EV", exact: true }).click();
  await page
    .getByRole("button", { name: "Remove vehicle", exact: true })
    .click();
  await page.getByRole("button", { name: "Remove EV", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/garage$/);
  await expect(
    page.getByRole("link", { name: "City EV", exact: true }),
  ).toBeVisible();
  await page.goto(firstUrl, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".sg-details .sg-metrics")).toContainText("275");
});

test("unsupported versions save without asking the user to invent technical data, then link directly to simple completion", async ({
  page,
}) => {
  await setup(page);
  await add(page, "Personal vehicle", "tesla-model-3", "unspecified");
  await expect(page.locator(".sg-details .sg-empty-specs")).toBeVisible();
  await expect(page.getByText("Unknown", { exact: true })).toHaveCount(0);
  await page.goto("/app/garage", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("link", { name: "Complete battery & range", exact: true })
    .click();
  await expect(page.locator(".sg-form")).toBeVisible();
  await expect(page.locator(".sg-fields input,.sg-fields select")).toHaveCount(
    5,
  );
});

test("brand changes reset model/version and failed saves retain all five selections", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/app/garage/new", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("combobox", { name: "Brand", exact: true })
    .selectOption("Tata");
  await page
    .getByRole("combobox", { name: "Model", exact: true })
    .selectOption("tata-nexon-ev");
  await page
    .getByRole("combobox", { name: "Version", exact: true })
    .selectOption("reference:tata-nexon-45-mr45-brochure");
  await page
    .getByRole("combobox", { name: "Brand", exact: true })
    .selectOption("TVS");
  await expect(
    page.getByRole("combobox", { name: "Model", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("combobox", { name: "Version", exact: true }),
  ).toHaveValue("");
  await page
    .getByRole("combobox", { name: "Model", exact: true })
    .selectOption("tvs-iqube");
  await page
    .getByRole("combobox", { name: "Model year", exact: true })
    .selectOption("2026");
  await page
    .getByRole("combobox", { name: "Version", exact: true })
    .selectOption("reference:tvs-iqube-31-comparison");
  await page.route("**/api/ev/garage/setup", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { message: "Please retry your save" } },
    }),
  );
  await page
    .getByRole("button", { name: "Add to my garage", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Please retry");
  await expect(
    page.getByRole("combobox", { name: "Model", exact: true }),
  ).toHaveValue("tvs-iqube");
  await expect(
    page.getByRole("combobox", { name: "Version", exact: true }),
  ).toHaveValue("reference:tvs-iqube-31-comparison");
});

test("responsive five-field layout at mobile, tablet and desktop widths", async ({
  page,
}, info) => {
  await setup(page);
  await page.goto("/app/garage/new", { waitUntil: "domcontentloaded" });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await expect(
      page.locator(".sg-fields input,.sg-fields select"),
    ).toHaveCount(5);
  }
  await page.screenshot({
    path: info.outputPath("simple-garage.png"),
    fullPage: true,
  });
});

test("garage remains behind authentication", async ({ page }) => {
  await setup(page, false);
  await page.goto("/app/garage/new", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
});
