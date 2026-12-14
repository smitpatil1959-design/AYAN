import { stationImport } from "./routes/station-import";
import { truecost } from "./routes/truecost";
import { saferoute } from "./routes/saferoute";
import { journeyproof } from "./routes/journeyproof";
import { stations, favorites } from "./routes/stations";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { HTTPException } from "hono/http-exception";
import type { Env } from "./env";
import { authenticate } from "./middleware/auth";
import { account } from "./routes/account";
import { accountExport } from "./routes/account-export";
import { fail } from "./errors";
import { ev, publicCatalog } from "./routes/ev";
import { runStationSchedule } from "./station-schedule";
import { productionIssues } from "./configuration";
import { backendReadiness } from "./routes/readiness";
import { refreshVdyut } from "./vdyut-service";

export const app = new Hono<Env>();
app.use("*", secureHeaders());
app.use("*", async (c, next) => {
  c.set("requestId", crypto.randomUUID());
  c.header("X-Request-ID", c.get("requestId"));
  c.header("Cache-Control", "no-store");
  const start = Date.now();
  await next();
  // Never log query strings, bodies, tokens, email addresses, or database errors.
  console.info(
    JSON.stringify({
      request_id: c.get("requestId"),
      method: c.req.method,
      status: c.res.status,
      duration_ms: Date.now() - start,
    }),
  );
});
app.use("*", async (c, next) => {
  const issues = productionIssues(c.env);

  if (issues.length) {
    console.error("AYAN_PRODUCTION_CONFIG_ISSUES", issues);

    fail(
      503,
      "PRODUCTION_CONFIG_INCOMPLETE",
      "Production configuration is incomplete. Check the deployment readiness report and Worker settings.",
    );
  }

  await next();
});
// The bare API origin is a useful entry point, not a workspace page.
app.get("/", (c) =>
  c.json({
    data: {
      service: "ayan-api",
      health: "/api/health",
      stations: "/api/stations",
      message:
        "AYAN backend API. Open the frontend on port 5173 during local development.",
    },
  }),
);
app.use("/api/*", async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = c.req.header("Origin");
  if (origin && !allowed.includes(origin))
    fail(403, "ORIGIN_FORBIDDEN", "This origin is not allowed.");
  return cors({
    origin: (value) => (allowed.includes(value) ? value : ""),
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    exposeHeaders: ["X-Request-ID", "Idempotency-Replayed"],
    maxAge: 600,
  })(c, next);
});
app.get("/api/health", (c) =>
  c.json({
    data: {
      status: "ok",
      service: "ayan-api",
      configured: Boolean(c.env.SUPABASE_URL && c.env.SUPABASE_PUBLISHABLE_KEY),
    },
  }),
);
app.use("/api/*", async (c, next) => {
  if (!c.env.API_RATE_LIMITER)
    fail(
      503,
      "LIMITER_UNAVAILABLE",
      "The account service is temporarily unavailable.",
    );
  const { success } = await c.env.API_RATE_LIMITER.limit({
    key: c.req.header("CF-Connecting-IP") ?? "local",
  });
  if (!success) {
    c.header("Retry-After", "60");
    fail(429, "RATE_LIMITED", "Too many requests. Try again in a minute.");
  }
  await next();
});
app.route("/api/ev", publicCatalog);
app.route("/api/stations", stations);
app.use("/api/*", authenticate);
app.use("/api/*", async (c, next) => {
  if (
    ((c.req.method === "POST" &&
      /^\/api\/(saferoute\/(plan|simulate|journeys(?:\/[a-f0-9-]+\/recalculate)?)|journeyproof\/proofs)$/i.test(
        c.req.path,
      )) ||
      (c.req.method === "PATCH" &&
        /^\/api\/saferoute\/journeys\/[a-f0-9-]+$/i.test(c.req.path))) &&
    c.env.JOURNEY_RATE_LIMITER
  ) {
    const { success } = await c.env.JOURNEY_RATE_LIMITER.limit({
      key: c.get("user").id,
    });
    if (!success) {
      c.header("Retry-After", "60");
      fail(
        429,
        "JOURNEY_RATE_LIMITED",
        "Too many journey calculations. Wait a minute before generating another plan or summary.",
      );
    }
  }
  await next();
});
app.route("/api/truecost", truecost);
app.use("/api/saferoute/*", async (c, next) => {
  if (["POST", "PATCH"].includes(c.req.method)) await refreshVdyut(c.env);
  await next();
});
app.route("/api/admin/readiness", backendReadiness);
app.route("/api/saferoute", saferoute);
app.route("/api/journeyproof", journeyproof);
app.route("/api", account);
app.route("/api", accountExport);
app.route("/api/admin/stations", stationImport);
app.route("/api/favorites/stations", favorites);
app.route("/api/ev", ev);
app.notFound((c) =>
  c.json(
    {
      error: {
        code: "NOT_FOUND",
        message: "Endpoint not found.",
        request_id: c.get("requestId"),
      },
    },
    404,
  ),
);
app.onError((error, c) => {
  if (error instanceof HTTPException) {
    let detail = {
      code: "REQUEST_FAILED",
      message: "The request could not be completed.",
    };
    try {
      detail = JSON.parse(error.message);
    } catch {
      /* keep safe message */
    }
    return c.json(
      { error: { ...detail, request_id: c.get("requestId") } },
      error.status,
    );
  }
  return c.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "Something went wrong. Try again.",
        request_id: c.get("requestId"),
      },
    },
    500,
  );
});
export default {
  fetch: app.fetch,
  scheduled(
    event: ScheduledController,
    env: Env["Bindings"],
    context: ExecutionContext,
  ) {
    if (new Date(event.scheduledTime).getUTCMinutes() % 15 === 0)
      context.waitUntil(runStationSchedule(env));
    context.waitUntil(refreshVdyut(env));
  },
};
