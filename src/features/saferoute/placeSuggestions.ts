import { pointSchema } from "../../../shared/saferoute";
import type { JourneyPoint } from "../../../shared/saferoute";

const suggestionsSchema = pointSchema.array().max(40);

export type SuggestionState = {
  query: string;
  status: "idle" | "waiting" | "loading" | "success" | "error";
  places: JourneyPoint[];
  error?: string;
};
export type PlaceCache = Map<
  string,
  { expires: number; places: JourneyPoint[] }
>;

/** Debounce each field independently and discard cancelled/outdated responses. */
export function schedulePlaceSuggestions(
  text: string,
  read: (query: string, signal: AbortSignal) => Promise<unknown>,
  update: (state: SuggestionState) => void,
  cache: PlaceCache,
  delayMs = 450,
) {
  const query = text.trim();
  const controller = new AbortController();
  const state = (
    status: SuggestionState["status"],
    places: JourneyPoint[] = [],
  ) => update({ query, status, places });
  if (query.length < 2) {
    state("idle");
    return () => controller.abort();
  }
  const hit = cache.get(query);
  if (hit && hit.expires > Date.now()) {
    state("success", hit.places);
    return () => controller.abort();
  }
  state("waiting");
  const timer = setTimeout(async () => {
    if (controller.signal.aborted) return;
    state("loading");
    try {
      const response = await read(query, controller.signal);
      if (controller.signal.aborted) return;
      const parsed = suggestionsSchema.safeParse(response);
      if (!parsed.success)
        throw new Error("Place suggestions are unavailable. Please try again.");
      const places = parsed.data;
      cache.set(query, { expires: Date.now() + 300000, places });
      if (cache.size > 32) cache.delete(cache.keys().next().value!);
      state("success", places);
    } catch (error) {
      if (!controller.signal.aborted)
        update({
          query,
          status: "error",
          places: [],
          error:
            error instanceof Error
              ? error.message
              : "Place suggestions are unavailable. Please try again.",
        });
    }
  }, delayMs);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
