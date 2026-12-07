/** Keep Auth/database calls finite and propagate request cancellation. */
export function boundedFetch(
  signal: AbortSignal,
  timeoutMs = 12000,
): typeof fetch {
  return (input, init) => {
    signal.throwIfAborted();
    const supplied =
      init?.signal ?? (input instanceof Request ? input.signal : undefined);
    return fetch(input, {
      ...init,
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(timeoutMs),
        ...(supplied ? [supplied] : []),
      ]),
    });
  };
}
