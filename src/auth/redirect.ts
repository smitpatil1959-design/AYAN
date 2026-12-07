export function safeNext(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 1000 ||
    /[\\\r\n]/.test(value)
  )
    return "/app";
  let url: URL;
  try {
    url = new URL(value, "https://ayan.invalid");
  } catch {
    return "/app";
  }
  if (
    !value.startsWith("/app") ||
    url.origin !== "https://ayan.invalid" ||
    url.hash ||
    !/^\/app(?:\/(?:settings|chargers|compare|journeys|journeyproof(?:\/shared\/[a-fA-F0-9-]{36})?|garage(?:\/(?:new|compatibility|[a-fA-F0-9-]{36}))?))?$/.test(
      url.pathname,
    )
  )
    return "/app";
  const query = new URLSearchParams();
  for (const [key, part] of url.searchParams) {
    if (
      ["journey", "proof", "station", "add"].includes(key) &&
      /^[a-fA-F0-9-]{36}$/.test(part)
    )
      query.set(key, part);
    if (key === "route" && ["time", "distance"].includes(part))
      query.set(key, part);
    if (key === "place" && /^[NWR]:\d{1,16}$/.test(part)) query.set(key, part);
    if (
      key === "q" &&
      part.length <= 80 &&
      /^[\p{L}\p{M}\p{N}\s.,'()/_-]*$/u.test(part)
    )
      query.set(key, part);
    if (!query.has(key)) return "/app";
  }
  return url.pathname + (query.size ? `?${query}` : "");
}
