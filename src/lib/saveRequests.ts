const requests = new Map<string, { key: string; expires: number }>();
const TTL = 15 * 60000;
/** Reuse an operation ID only while a save is in flight or its response is uncertain. */
export function beginSaveRequest(
  user: string,
  path: string,
  body: string,
  now = Date.now(),
) {
  for (const [id, value] of requests)
    if (value.expires <= now) requests.delete(id);
  const scope = JSON.stringify([user, path, body]);
  const existing = requests.get(scope);
  if (existing) return { scope, key: existing.key };
  if (requests.size >= 64) requests.delete(requests.keys().next().value!);
  const key = crypto.randomUUID();
  requests.set(scope, { key, expires: now + TTL });
  return { scope, key };
}
export function completeSaveRequest(request: { scope: string; key: string }) {
  if (requests.get(request.scope)?.key === request.key)
    requests.delete(request.scope);
}
export function clearSaveRequests() {
  requests.clear();
}
