import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "./tests/browser",
  // A new run must not delete results held open by OneDrive or another process.
  outputDir: `./scratch/browser-runs/${Date.now()}-${process.pid}`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Cold Vite transforms and browser startup can exceed 30s on synced folders.
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5174",
    channel: "chrome",
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROME_EXECUTABLE ??
        (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe")
          ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
          : undefined),
    },
    headless: true,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    timeout: 20000,
    command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174",
    url: "http://127.0.0.1:5174",
    reuseExistingServer: false,
    env: {
      AYAN_TEST_SERVER: "1",
      VITE_SUPABASE_URL: "https://qa-fixture.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture_only",
      VITE_API_BASE_URL: "",
    },
  },
});
