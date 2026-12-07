import type { Context } from "hono";
import type { Env } from "./env";
import { trustedStorage } from "./trusted-storage";
import { fail } from "./errors";

type Table =
  "charging_comparisons" | "journey_plans" | "journeyproof_summaries";
const pending = new Map<
  string,
  { hash: string; promise: Promise<Record<string, unknown>> }
>();
export function canonicalPayload(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalPayload).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalPayload(v)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** Server-calculated inserts only. RLS reads and a database unique key protect retries. */
export async function saveCalculated(
  c: Context<Env>,
  table: Table,
  request: unknown,
  create: () => Promise<Record<string, unknown>>,
  fields = "id",
) {
  const storage = trustedStorage(c),
    owner = c.get("user").id;
  const key = c.req.header("Idempotency-Key");
  if (
    key &&
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      key,
    )
  )
    fail(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "Use a UUID as the save request identifier.",
    );
  const hash = key
    ? [
        ...new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(canonicalPayload(request)),
          ),
        ),
      ]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")
    : null;
  const read = async () => {
    const { data, error } = await c
      .get("db")
      .from(table)
      .select(fields + ",request_hash")
      .eq("user_id", owner)
      .eq("request_id", key!)
      .maybeSingle();
    if (error)
      fail(
        503,
        "IDEMPOTENCY_STORAGE_NOT_READY",
        "Secure retry storage is unavailable. Apply the current database migrations before saving.",
      );
    if (!data) return null;
    const row = data as unknown as Record<string, unknown>;
    if (row.request_hash !== hash)
      fail(
        409,
        "IDEMPOTENCY_CONFLICT",
        "This save identifier was already used for different inputs. Start a new save.",
      );
    const { request_hash: _, ...record } = row;
    c.header("Idempotency-Replayed", "true");
    return record;
  };
  const scope = `${c.env.SUPABASE_URL}:${owner}:${table}:${key}`;
  if (key) {
    const existing = await read();
    if (existing) return existing;
    const running = pending.get(scope);
    if (running) {
      if (running.hash !== hash)
        fail(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This save identifier is processing different inputs.",
        );
      c.header("Idempotency-Replayed", "true");
      return running.promise;
    }
    if (pending.size >= 128)
      fail(503, "SAVE_BUSY", "Saving is busy. Retry this request shortly.");
  }
  const promise = (async () => {
    const record = await create();
    const { data, error } = await storage
      .from(table)
      .insert({
        ...record,
        user_id: owner,
        ...(key ? { request_id: key, request_hash: hash } : {}),
      })
      .select(fields)
      .single();
    if (error?.code === "23505" && key) {
      const raced = await read();
      if (raced) return raced;
    }
    const payload: unknown = data;
    if (
      error ||
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload)
    )
      fail(
        503,
        "CALCULATED_SAVE_FAILED",
        "The calculated result could not be saved. Retry using the same request identifier.",
      );
    return payload as Record<string, unknown>;
  })();
  if (key) pending.set(scope, { hash: hash!, promise });
  try {
    return await promise;
  } finally {
    if (key && pending.get(scope)?.promise === promise) pending.delete(scope);
  }
}
