import { spawn } from "node:child_process";
import { readdir, mkdir, writeFile, open } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Run only in an execution environment approved for the complete release workflow.
// No deployment, migration application, real-account creation or hosted writes.
const root = fileURLToPath(new URL("../", import.meta.url));
const folder = resolve(root, "scratch/release-verification");
await mkdir(folder, { recursive: true });
const tests = (await readdir(resolve(root, "tests")))
  .filter((f) => f.endsWith(".test.ts"))
  .sort()
  .map((f) => `tests/${f}`);
const steps = [
  ["frontend-typecheck", ["node_modules/typescript/bin/tsc", "--noEmit"]],
  [
    "worker-typecheck",
    ["node_modules/typescript/bin/tsc", "-p", "tsconfig.worker.json"],
  ],
  ["unit-api-database", ["--import", "tsx", "--test", ...tests]],
  ["frontend-build", ["node_modules/vite/bin/vite.js", "build"]],
  [
    "browser-fixture-workflows",
    ["node_modules/@playwright/test/cli.js", "test"],
  ],
  ["production-configuration", ["scripts/check-production.mjs"]],
];
const checks = [];
for (const [name, args] of steps) {
  console.log(`Checking ${name}...`);
  const logPath = resolve(folder, name + ".log");
  const handle = await open(logPath, "w");
  const started = Date.now();
  const outcome = await new Promise((resolveStep) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", handle.fd, handle.fd],
    });
    let finished = false;
    const finish = (value) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolveStep(value);
      }
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ status: "FAIL", reason: "TIMEOUT" });
    }, 5 * 60000);
    child.on("error", () =>
      finish({ status: "FAIL", reason: "PROCESS_START_FAILED" }),
    );
    child.on("exit", (code) =>
      finish({ status: code === 0 ? "PASS" : "FAIL", exit_code: code }),
    );
  });
  await handle.close();
  checks.push({
    name,
    ...outcome,
    duration_ms: Date.now() - started,
    log: `scratch/release-verification/${name}.log`,
  });
}
const report = {
  checked_at: new Date().toISOString(),
  local_checks_passed: checks.every((c) => c.status === "PASS"),
  production_certified: false,
  scope:
    "Local compilation/build and synthetic-provider browser/API/SQL checks. Not a deployed or real-account certification.",
  checks,
  outstanding_hosted_acceptance: [
    "production URLs/CORS/secrets",
    "all hosted migrations and two-account RLS",
    "real signup/login/OAuth/email",
    "reviewed vehicle/equipment/tariff data",
    "real road/source planning and backups",
    "private save/reopen/recalculate",
    "JourneyProof export/recipient access/revocation",
    "deployment smoke, quotas and backup restore",
  ],
};
await writeFile(
  resolve(root, "docs/release-verification.json"),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
if (!report.local_checks_passed) process.exitCode = 1;
