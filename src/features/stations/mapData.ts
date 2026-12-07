import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type {
  StationPinPage,
  NationalCoveragePage,
} from "../../../shared/stations";
import { readStations } from "./data";
import { stationQuery } from "../../../shared/stations";
import { isCountryMap } from "../../../shared/station-map";

function usePageVisible() {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}
/** Compact marker pages load independently of card pagination. */
export function useStationPins(
  search: URLSearchParams,
  enabled: boolean,
  authenticated: boolean,
  userId?: string,
  sourceVersion?: string,
) {
  const params = new URLSearchParams(search);
  params.delete("offset");
  params.delete("limit");
  if (
    params.get("compatibility") === "all" &&
    params.get("sort") !== "compatibility"
  )
    params.delete("vehicle_id");
  const scope = params.toString();
  const parsed = stationQuery.safeParse(Object.fromEntries(params));
  const countryCursor = parsed.success && isCountryMap(parsed.data);
  const visible = usePageVisible();
  const client = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["station-pins", userId, scope],
    initialPageParam: (countryCursor ? "" : 0) as string | number,
    queryFn: ({ pageParam, signal }) =>
      readStations<StationPinPage>(
        countryCursor
          ? `/stations/map?${scope}&pagination=cursor${pageParam ? `&after_id=${encodeURIComponent(pageParam)}` : ""}`
          : `/stations/map?${scope}&offset=${pageParam}`,
        authenticated,
        { signal },
      ),
    getNextPageParam: (page) =>
      countryCursor
        ? (page.pagination.next_cursor ?? undefined)
        : (page.pagination.next_offset ?? undefined),
    enabled,
    // Positions do not change with every status snapshot. Refetching every page
    // each minute would exhaust the API quota for a national directory.
    staleTime: 300000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
  const lastSource = useRef({ scope, sourceVersion });
  useEffect(() => {
    const previous = lastSource.current;
    lastSource.current = { scope, sourceVersion };
    if (
      enabled &&
      sourceVersion &&
      (previous.scope !== scope || previous.sourceVersion !== sourceVersion)
    )
      void client.resetQueries({
        queryKey: ["station-pins", userId, scope],
        exact: true,
      });
  }, [sourceVersion, enabled, userId, scope, client]);
  useEffect(() => {
    if (!enabled || !visible) return;
    // Refresh directory positions occasionally, with the same paced traversal.
    const timer = setInterval(
      () =>
        void client.resetQueries({
          queryKey: ["station-pins", userId, scope],
          exact: true,
        }),
      300000,
    );
    return () => clearInterval(timer);
  }, [enabled, visible, userId, scope, client]);
  useEffect(() => {
    if (
      !enabled ||
      !visible ||
      !query.hasNextPage ||
      query.isFetching ||
      query.isError
    )
      return;
    const timer = setTimeout(() => void query.fetchNextPage(), 1500);
    return () => clearTimeout(timer);
  }, [
    enabled,
    visible,
    query.hasNextPage,
    query.isFetching,
    query.isError,
    query.fetchNextPage,
  ]);
  const pins = useMemo(
    () => [
      ...new Map(
        (query.data?.pages.flatMap((page) => page.stations) ?? []).map((p) => [
          p.id,
          p,
        ]),
      ).values(),
    ],
    [query.data],
  );
  const last = query.data?.pages.at(-1);
  return {
    ...query,
    // A retry starts a paced traversal, instead of refetching every cached page.
    refetch: () =>
      client.resetQueries({
        queryKey: ["station-pins", userId, scope],
        exact: true,
      }),
    pins,
    limited: !query.hasNextPage && !!last?.pagination.scan_limited,
  };
}
/** One bounded, cached country page at a time; pause in hidden tabs. */
export function useIndiaCoverage() {
  const visible = usePageVisible(),
    client = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["india-coverage"],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      readStations<NationalCoveragePage>("/stations/coverage/india", false, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ after: pageParam }),
        signal,
      }),
    getNextPageParam: (page) => page.next_after ?? undefined,
    staleTime: 21600000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const count = query.data?.pages.length ?? 0;
  useEffect(() => {
    if (!visible || !query.hasNextPage || query.isFetching || query.isError)
      return;
    // Keep public provider calls and local API requests modest even with a warm cache.
    const timer = setTimeout(() => void query.fetchNextPage(), 5000);
    return () => clearTimeout(timer);
  }, [
    visible,
    query.hasNextPage,
    query.isFetching,
    query.isError,
    query.fetchNextPage,
  ]);
  useEffect(() => {
    if (!count || (count !== 1 && count % 5 !== 0 && query.hasNextPage)) return;
    void client.resetQueries({ queryKey: ["station-pins"] });
    void client.invalidateQueries({ queryKey: ["stations"] });
    void client.invalidateQueries({ queryKey: ["station-operators"] });
  }, [count, query.hasNextPage, client]);
  return query;
}
