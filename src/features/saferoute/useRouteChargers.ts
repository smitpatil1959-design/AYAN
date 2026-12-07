import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JourneyResult, RoutePlan } from "../../../shared/saferoute";
import type { StationPin } from "../../../shared/stations";
import { useStationPins } from "../stations/mapData";
import { readStations } from "../stations/data";
import type { StationPage } from "../stations/data";
import { routeCorridor } from "./routeCorridor";
import { loadRouteChargerCoverage } from "./routeChargerCoverage";
import type { RouteStationInfo } from "./routeChargerCoverage";

export function useRouteChargers(
  result: JourneyResult | null,
  plan: RoutePlan | null,
) {
  const scope = useMemo(() => routeCorridor(plan), [plan]);
  const client = useQueryClient();
  const [progress, setProgress] = useState(0);
  const [observed, setObserved] = useState<StationPin[]>([]);
  const [observedDetails, setObservedDetails] = useState<RouteStationInfo[]>(
    [],
  );
  useEffect(() => {
    setProgress(0);
    setObserved([]);
    setObservedDetails([]);
  }, [scope.key]);
  const search = new URLSearchParams({ country: "IN" });
  for (const [k, v] of Object.entries(scope.bounds ?? {}))
    search.set(k, String(v));
  const pins = useStationPins(search, !!scope.bounds, false, undefined);
  const coverage = useQuery({
    queryKey: ["trip-corridor-coverage", scope.key],
    enabled: !!scope.bounds && !!scope.samples.length,
    staleTime: 21600000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const data = await loadRouteChargerCoverage(
        scope.samples,
        signal,
        (path, signal) => readStations<StationPage>(path, false, { signal }),
        ({ checked, observed, details }) => {
          setProgress(checked);
          setObserved(observed);
          setObservedDetails(details);
        },
      );
      await client.invalidateQueries({ queryKey: ["station-pins"] });
      return data;
    },
  });
  const locations = useMemo(() => {
    const known =
      result?.nodes.flatMap((n) =>
        n.station_id
          ? [
              {
                id: n.station_id,
                name: n.point.label,
                latitude: n.point.lat,
                longitude: n.point.lon,
              },
            ]
          : [],
      ) ?? [];
    return scope.filter([
      ...pins.pins,
      ...(coverage.data?.observed ?? []),
      ...observed,
      ...known,
    ]);
  }, [scope, pins.pins, result, coverage.data, observed]);
  return {
    locations,
    details: new Map(
      [...(coverage.data?.details ?? []), ...observedDetails].map((station) => [
        station.id,
        station,
      ]),
    ),
    progress: coverage.isFetching
      ? progress
      : (coverage.data?.checked ?? progress),
    checkingSource: coverage.isFetching,
    totalAreas: scope.samples.length,
    loading: pins.isFetching || !!pins.hasNextPage || coverage.isFetching,
    limited:
      pins.limited ||
      !!coverage.data?.limited ||
      !!coverage.data?.failed ||
      coverage.isError,
    error: pins.error,
    retry: () => {
      void pins.refetch();
      void coverage.refetch();
    },
  };
}
