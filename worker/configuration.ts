import type { Env } from "./env";
export function productionIssues(env: Env["Bindings"]) {
  if (env.APP_ENV !== "production") return [];
  const issues: string[] = [];
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== "https:" || /YOUR_PROJECT|example\./i.test(url.host))
      issues.push("SUPABASE_URL");
  } catch {
    issues.push("SUPABASE_URL");
  }
  if (
    !env.SUPABASE_PUBLISHABLE_KEY ||
    /YOUR_|fixture|placeholder/i.test(env.SUPABASE_PUBLISHABLE_KEY)
  )
    issues.push("SUPABASE_PUBLISHABLE_KEY");
  try {
    if (
      env.SUPABASE_PUBLISHABLE_KEY.startsWith("sb_secret_") ||
      JSON.parse(atob(env.SUPABASE_PUBLISHABLE_KEY.split(".")[1] ?? "e30="))
        .role === "service_role"
    )
      issues.push("PRIVILEGED_API_KEY");
  } catch {
    /* Publishable sb_ keys are not JWTs. */
  }
  const origins = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    !origins.length ||
    origins.some((origin) => {
      try {
        const url = new URL(origin);
        return (
          url.protocol !== "https:" ||
          url.origin !== origin ||
          /^(localhost|127\.|0\.|\[::1\])/.test(url.hostname) ||
          url.username ||
          url.password
        );
      } catch {
        return true;
      }
    })
  )
    issues.push("ALLOWED_ORIGINS");
  if (!env.API_RATE_LIMITER) issues.push("API_RATE_LIMITER");
  if (!env.JOURNEY_RATE_LIMITER) issues.push("JOURNEY_RATE_LIMITER");
  return issues;
}
