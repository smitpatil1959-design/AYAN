import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
const uid = "11111111-1111-4111-8111-111111111111";

test("Disabled Google provider shows an AYAN message without navigating to an error document", async ({
  page,
}) => {
  await fixture(page);
  await page.route("https://qa-fixture.supabase.co/auth/v1/settings", (r) =>
    r.fulfill({ json: { external: { google: false } } }),
  );
  let authorizations = 0;
  await page.route(
    "https://qa-fixture.supabase.co/auth/v1/authorize?**",
    (r) => {
      authorizations++;
      return r.abort();
    },
  );
  await page.goto("/auth/sign-in", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect(
    page.getByText(
      "Google sign-in is not enabled for AYAN yet. Please sign in with email.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeEnabled();
  expect(authorizations).toBe(0);
});

test("Google button starts PKCE without requiring email or password and preserves the requested page", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.route(
    "https://qa-fixture.supabase.co/auth/v1/authorize?**",
    (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<p>Mock OAuth authorization endpoint. No Google account contacted.</p>",
      }),
  );
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  const access = page.getByRole("navigation", { name: "Account access" });
  await access
    .getByRole("link", { name: "Create account", exact: true })
    .click();
  await expect(page.getByLabel("Full name", { exact: true })).toBeVisible();
  await access.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Forgot password?", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  const authorize = page.waitForRequest(
    (request) => new URL(request.url()).pathname === "/auth/v1/authorize",
  );
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  const url = new URL((await authorize).url());
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
  const callback = new URL(url.searchParams.get("redirect_to")!);
  expect(callback.pathname).toBe("/auth/callback");
  expect(callback.searchParams.get("next")).toBe("/app/journeyproof");
  expect(state.loginCalls).toHaveLength(0);
});
test("Google callback opens the intended workspace after a valid session is restored", async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto("/auth/callback?flow=google&next=%2Fapp%2Fgarage", {
    waitUntil: "domcontentloaded",
  });
  await expect(page).toHaveURL(/\/app\/garage$/);
});
test("cancelled Google sign-in shows a safe retry message", async ({
  page,
}) => {
  await fixture(page);
  await page.goto(
    "/auth/callback?flow=google&next=%2Fapp%2Fjourneyproof&error=access_denied&error_description=PRIVATE_PROVIDER_DETAIL",
    { waitUntil: "domcontentloaded" },
  );
  await expect(page.getByRole("alert")).toContainText(
    "Google sign-in was cancelled",
  );
  await expect(page.getByText("PRIVATE_PROVIDER_DETAIL")).toHaveCount(0);
  await page
    .getByRole("link", { name: "Back to sign in", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
});
test("Unexpected rendering failures show a recoverable screen without private exception details", async ({
  page,
}) => {
  await fixture(page, true);
  await page.route("**/src/features/journeyproof/JourneyProof.tsx*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'export default function Crash(){throw new Error("PRIVATE EXCEPTION FIXTURE");}',
    }),
  );
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", {
      name: "Something interrupted your workspace.",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("PRIVATE EXCEPTION FIXTURE", { exact: true }),
  ).toHaveCount(0);
  await page.unroute("**/src/features/journeyproof/JourneyProof.tsx*");
  await page.getByRole("button", { name: "Reload AYAN", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your trip readiness." }),
  ).toBeVisible();
});
function session() {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token:
      "eyJhbGciOiJIUzI1NiJ9." +
      Buffer.from(JSON.stringify({ sub: uid, exp: expires_at })).toString(
        "base64url",
      ) +
      ".fixture",
    refresh_token: "fixture_refresh",
    expires_at,
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: uid,
      aud: "authenticated",
      role: "authenticated",
      email: "fixture@example.invalid",
      app_metadata: {},
      user_metadata: { full_name: "Fixture Driver" },
      created_at: "2026-11-18T00:00:00Z",
    },
  };
}
async function fixture(page: Page, authenticated = false, refresh = false) {
  const loginCalls: any[] = [],
    signupCalls: any[] = [];
  let refreshes = 0,
    first = refresh;
  if (authenticated)
    await page.addInitScript(
      (data) =>
        localStorage.setItem("sb-qa-fixture-auth-token", JSON.stringify(data)),
      session(),
    );
  await page.route("https://qa-fixture.supabase.co/**", async (r) => {
    const url = new URL(r.request().url()),
      body = r.request().postData() ? r.request().postDataJSON() : null;
    if (url.pathname.endsWith("/signup")) {
      signupCalls.push(body);
      return r.fulfill({ json: { ...session().user, identities: [] } });
    }
    if (url.pathname.endsWith("/settings"))
      return r.fulfill({ json: { external: { google: true } } });
    if (url.pathname.endsWith("/token")) {
      if (url.searchParams.get("grant_type") === "refresh_token") refreshes++;
      else loginCalls.push(body);
      return r.fulfill({ json: session() });
    }
    return r.fulfill({ json: session().user });
  });
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/journeyproof/proofs" && first) {
      first = false;
      return r.fulfill({
        status: 401,
        json: { error: { code: "UNAUTHORIZED", message: "Session expired" } },
      });
    }
    let data: unknown = null;
    if (path === "/api/ev/garage")
      data = {
        vehicles: [],
        active_vehicle_id: null,
        default_vehicle_id: null,
        next_offset: null,
      };
    else if (path === "/api/profile")
      data = {
        id: uid,
        full_name: "Fixture Driver",
        country_code: "IN",
        preferred_language: "en",
      };
    else if (path === "/api/auth/me")
      data = { id: uid, email: "fixture@example.invalid", roles: ["driver"] };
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
    else if (path === "/api/saferoute/journeys")
      data = { journeys: [], next_offset: null };
    else if (path === "/api/journeyproof/proofs")
      data = { proofs: [], next_offset: null };
    return r.fulfill({ json: { data } });
  });
  return { loginCalls, signupCalls, refreshes: () => refreshes };
}
test("Registration validates matching passwords, uses Supabase signup and opens email verification", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/auth/sign-up", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Full name", { exact: true }).fill("Fixture Driver");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("fixture@example.invalid");
  await page.locator("input[name=password]").fill("FixtureOnly!12345");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("DifferentOnly!12345");
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("passwords do not match");
  expect(state.signupCalls).toHaveLength(0);
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("FixtureOnly!12345");
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(page).toHaveURL(/auth\/verify-email/);
  expect(state.signupCalls).toHaveLength(1);
  expect(state.signupCalls[0].data.full_name).toBe("Fixture Driver");
});
test("Protected JourneyProof survives login and sign out clears private workspace access", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/auth\/sign-in/);
  await page
    .getByLabel("Email address", { exact: true })
    .fill("fixture@example.invalid");
  await page.locator("input[name=password]").fill("FixtureOnly!12345");
  await page
    .getByRole("button", { name: "Sign in to AYAN", exact: true })
    .click();
  await expect(page).toHaveURL(/\/app\/journeyproof$/);
  await expect(
    page.getByRole("heading", { name: "Your trip readiness." }),
  ).toBeVisible();
  expect(state.loginCalls).toHaveLength(1);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/auth\/sign-in/);
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/auth\/sign-in/);
});
test("An expired API session refreshes once and retries without losing the private page", async ({
  page,
}) => {
  const state = await fixture(page, true, true);
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Your trip readiness." }),
  ).toBeVisible();
  await expect.poll(() => state.refreshes()).toBe(1);
  await expect(
    page.getByText(
      "Your saved summaries will appear here. Start with a journey you want to review.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/app\/journeyproof/);
});

test("A late unauthorized response after sign-out cannot refresh or replay a private request", async ({
  page,
}) => {
  const state = await fixture(page, true);
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByText(
      "Your saved summaries will appear here. Start with a journey you want to review.",
    ),
  ).toBeVisible();
  let release: () => void = () => {};
  let started = false;
  await page.route("**/api/journeyproof/proofs", async (route) => {
    started = true;
    await new Promise<void>((resume) => {
      release = resume;
    });
    await route.fulfill({
      status: 401,
      json: { error: { code: "UNAUTHORIZED", message: "Late response" } },
    });
  });
  await page.evaluate(async () => {
    const path = "/src/lib/api.ts";
    const module = await import(path);
    (window as any).__phase06Pending = module
      .api("/journeyproof/proofs")
      .then(() => ({ code: "UNEXPECTED_SUCCESS" }))
      .catch((error: any) => ({ code: error.code }));
  });
  await expect.poll(() => started).toBe(true);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/auth\/sign-in/);
  release();
  expect(
    await page.evaluate(async () => await (window as any).__phase06Pending),
  ).toEqual({ code: "SESSION_CHANGED" });
  expect(state.refreshes()).toBe(0);
});

test("Saving through token refresh retains one idempotency key", async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Your trip readiness." }),
  ).toBeVisible();
  const keys: (string | undefined)[] = [];
  await page.route("**/api/truecost/comparisons", async (r) => {
    keys.push(r.request().headers()["idempotency-key"]);
    await r.fulfill(
      keys.length === 1
        ? {
            status: 401,
            json: { error: { code: "UNAUTHORIZED", message: "TEST expired" } },
          }
        : { status: 201, json: { data: { id: "TEST ONLY" } } },
    );
  });
  const result = await page.evaluate(async () => {
    const path = "/src/lib/api.ts",
      module = await import(path);
    return module.api("/truecost/comparisons", {
      method: "POST",
      body: JSON.stringify({ name: "SYNTHETIC TRANSPORT TEST" }),
    });
  });
  expect(result).toEqual({ id: "TEST ONLY" });
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
});

test("An account change during refresh cannot replay the original user's save", async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto("/app/journeyproof", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Your trip readiness." }),
  ).toBeVisible();
  const changed = session();
  changed.user.id = "66666666-6666-4666-8666-666666666666";
  changed.access_token =
    "eyJhbGciOiJIUzI1NiJ9." +
    Buffer.from(
      JSON.stringify({ sub: changed.user.id, exp: changed.expires_at }),
    ).toString("base64url") +
    ".fixture";
  await page.route("https://qa-fixture.supabase.co/auth/v1/token**", (r) =>
    r.fulfill({ json: changed }),
  );
  let saves = 0;
  await page.route("**/api/truecost/comparisons", (r) => {
    saves++;
    return r.fulfill({
      status: 401,
      json: { error: { code: "UNAUTHORIZED", message: "TEST expired" } },
    });
  });
  const result = await page.evaluate(async () => {
    const path = "/src/lib/api.ts",
      module = await import(path);
    try {
      await module.api("/truecost/comparisons", {
        method: "POST",
        body: JSON.stringify({ name: "SYNTHETIC TRANSPORT TEST" }),
      });
      return "UNEXPECTED_SUCCESS";
    } catch (error) {
      return (error as { code: string }).code;
    }
  });
  expect(result).toBe("SESSION_CHANGED");
  expect(saves).toBe(1);
});

// Prepared browser acceptance for account remediation; no real accounts or email.
test("a missing profile is repaired once through an owner-only POST and then loaded", async ({
  page,
}) => {
  await fixture(page, true);
  let repaired = false,
    repairs = 0;
  await page.route("**/api/account/repair", async (route) => {
    repairs++;
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({});
    repaired = true;
    await route.fulfill({ json: { data: { repaired: true } } });
  });
  await page.route("**/api/profile", (route) =>
    route.fulfill(
      repaired
        ? {
            json: {
              data: {
                id: uid,
                full_name: "Recovered driver",
                avatar_url: null,
                country_code: "IN",
                preferred_language: "en",
              },
            },
          }
        : {
            status: 404,
            json: {
              error: {
                code: "ACCOUNT_NOT_PROVISIONED",
                message: "Missing profile",
              },
            },
          },
    ),
  );
  await page.goto("/app/settings", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    "Recovered driver",
  );
  expect(repairs).toBe(1);
  await expect(page).toHaveURL(/\/app\/settings/);
});

test("application-data export only downloads after all owner-scoped resources finish", async ({
  page,
}) => {
  await fixture(page, true);
  const resources = [
    "profile",
    "preferences",
    "roles",
    "garage",
    "garage_settings",
    "charging_paths",
    "favorites",
    "comparisons",
    "journeys",
    "proofs",
    "shares",
  ];
  const visited: string[] = [];
  await page.route("**/api/account/export?**", async (route) => {
    const resource = new URL(route.request().url()).searchParams.get(
        "resource",
      )!,
      index = resources.indexOf(resource);
    visited.push(resource);
    await route.fulfill({
      json: {
        data: {
          format_version: 1,
          account_id: uid,
          generated_at: new Date().toISOString(),
          resource,
          records: [],
          next: resources[index + 1]
            ? { resource: resources[index + 1] }
            : null,
        },
      },
    });
  });
  await page.goto("/app/settings#account-security", {
    waitUntil: "domcontentloaded",
  });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download my data", exact: true })
    .click();
  expect((await download).suggestedFilename()).toMatch(
    /^ayan-account-.*\.json$/,
  );
  expect(visited).toEqual(resources);
});

test("failed exports show an error and never download partial account data", async ({
  page,
}) => {
  await fixture(page, true);
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.route("**/api/account/export?**", (route) =>
    route.fulfill({
      status: 503,
      json: {
        error: {
          code: "ACCOUNT_EXPORT_UNAVAILABLE",
          message: "Complete export unavailable",
        },
      },
    }),
  );
  await page.goto("/app/settings#account-security", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: "Download my data", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Complete export unavailable",
  );
  expect(downloads).toBe(0);
});

test("account deletion requires exact confirmation and handles the recent-sign-in requirement", async ({
  page,
}) => {
  await fixture(page, true);
  await page.route("**/api/account", (route) =>
    route.fulfill({
      status: 403,
      json: {
        error: {
          code: "FRESH_AUTH_REQUIRED",
          message: "Sign in again before deleting your account",
        },
      },
    }),
  );
  await page.goto("/app/settings#account-security", {
    waitUntil: "domcontentloaded",
  });
  const remove = page.getByRole("button", {
    name: "Permanently delete my account",
    exact: true,
  });
  await expect(remove).toBeDisabled();
  await page
    .getByLabel("Type DELETE MY ACCOUNT to confirm")
    .fill("DELETE MY ACCOUNT");
  await remove.click();
  await expect(
    page.getByRole("button", {
      name: "Sign in again to continue",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/app\/settings/);
});
