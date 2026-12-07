import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { api, openCalculated } from "../../lib/api";
import { useDraftState } from "../../lib/workspaceDraft";
import { useAuth } from "../../auth/AuthProvider";
import { useActiveVehicle } from "../garage/data";
import type { Station } from "../../../shared/stations";
import type { StationPage } from "../stations/data";
import { comparisonInput } from "../../../shared/truecost";
import type {
  ComparisonInput,
  ComparisonResult,
} from "../../../shared/truecost";
import { ComparisonStudio } from "./ComparisonStudio";
import type {
  ChargeField,
  SavedComparison as Saved,
  SavedComparisonDetail as SavedDetail,
} from "./ComparisonStudio";

export default function TrueCost() {
  const resultAnchor = useRef<HTMLDivElement>(null);
  const { session } = useAuth();
  const active = useActiveVehicle(),
    reduced = useReducedMotion(),
    client = useQueryClient();
  const [params] = useSearchParams();
  const [query, setQuery] = useDraftState("truecost", "query", ""),
    [search, setSearch] = useDraftState("truecost", "search", ""),
    [offset, setOffset] = useState(0);
  const [selected, setSelected] = useDraftState<Station[]>(
      "truecost",
      "selected",
      [],
    ),
    [connectors, setConnectors] = useDraftState<Record<string, string>>(
      "truecost",
      "connectors",
      {},
    );
  const [current, setCurrent] = useDraftState("truecost", "current", 20),
    [target, setTarget] = useDraftState("truecost", "target", 80),
    [efficiency, setEfficiency] = useDraftState("truecost", "efficiency", 90),
    [power, setPower] = useDraftState("truecost", "power", 80),
    [parking, setParking] = useDraftState("truecost", "parking", 0);
  const [name, setName] = useDraftState(
      "truecost",
      "name",
      "My charging comparison",
    ),
    [savedOffset, setSavedOffset] = useState(0),
    [saved, setSaved] = useDraftState<SavedDetail | null>(
      "truecost",
      "saved",
      null,
    ),
    [remove, setRemove] = useState<string | null>(null),
    [notice, setNotice] = useState("");
  const stationQuery = useQuery({
    queryKey: ["truecost-stations", search, offset],
    queryFn: () =>
      api<StationPage>(
        "/stations?" +
          new URLSearchParams({
            q: search,
            offset: String(offset),
            limit: "20",
          }),
      ),
  });
  const history = useQuery({
    queryKey: ["truecost-saved", session?.user.id, savedOffset],
    queryFn: () =>
      api<{ comparisons: Saved[]; next_offset: number | null }>(
        "/truecost/comparisons?offset=" + savedOffset,
      ),
  });
  const initialId = params.get("station");
  useEffect(() => {
    let disposed = false;
    if (initialId && /^[0-9a-f-]{36}$/i.test(initialId))
      api<Station>("/stations/" + initialId)
        .then((s) => {
          if (!disposed)
            setSelected((old) =>
              old.some((v) => v.id === s.id) ? old : [s, ...old].slice(0, 5),
            );
        })
        .catch(() => {
          if (!disposed)
            setNotice(
              "The linked station could not be loaded. Search for another location.",
            );
        });
    return () => {
      disposed = true;
    };
  }, [initialId]);
  const input = useMemo(
    () => ({
      vehicle_id: active.vehicle?.id,
      stations: selected.map((s) => ({
        station_id: s.id,
        connector_id:
          connectors[s.id] ??
          s.connectors.find((c) => c.mode === "AC" || c.mode === "DC")?.id ??
          "",
      })),
      current_pct: current,
      target_pct: target,
      efficiency_pct: efficiency,
      average_power_pct: power,
      extra_parking_minutes: parking,
    }),
    [
      active.vehicle?.id,
      selected,
      connectors,
      current,
      target,
      efficiency,
      power,
      parking,
    ],
  );
  const key = JSON.stringify(input),
    valid = comparisonInput.safeParse(input);
  const [lastCalculation, setLastCalculation] = useDraftState<{
    key: string;
    result: ComparisonResult;
  } | null>("truecost", "calculation", null);
  const calculation = useMutation({
    mutationFn: async (body: ComparisonInput) => ({
      key: JSON.stringify(body),
      result: await api<ComparisonResult>("/truecost/calculate", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    }),
    onSuccess: (data) => setLastCalculation(data),
  });
  const actions = useMutation({
    mutationFn: async (action: {
      kind: "save" | "load" | "recalculate" | "delete";
      id?: string;
    }) => {
      setNotice("");
      if (action.kind === "save") {
        await api("/truecost/comparisons", {
          method: "POST",
          body: JSON.stringify({ name, input }),
        });
        setNotice("Comparison saved with a newly calculated snapshot.");
      }
      if (action.kind === "load")
        setSaved(
          await openCalculated<SavedDetail>(
            "/truecost/comparisons/" + action.id,
          ),
        );
      if (action.kind === "recalculate") {
        const value = await api<ComparisonResult>(
          "/truecost/comparisons/" + action.id + "/recalculate",
          { method: "POST" },
        );
        setSaved((old) => (old ? { ...old, snapshot: value } : old));
        setNotice(
          "Saved comparison recalculated using current vehicle and tariff records.",
        );
      }
      if (action.kind === "delete") {
        await api("/truecost/comparisons/" + action.id, { method: "DELETE" });
        if (saved?.id === action.id) setSaved(null);
        setRemove(null);
        setNotice("Comparison deleted.");
      }
      await client.invalidateQueries({ queryKey: ["truecost-saved"] });
    },
  });
  const result =
    saved?.snapshot ??
    (lastCalculation?.key === key ? lastCalculation.result : null);
  useEffect(() => {
    if (calculation.data || saved?.snapshot)
      resultAnchor.current?.scrollIntoView({
        block: "start",
        behavior: reduced ? "instant" : "smooth",
      });
  }, [calculation.data, saved?.snapshot, reduced]);
  function toggle(s: Station) {
    setSaved(null);
    setSelected((old) =>
      old.some((v) => v.id === s.id)
        ? old.filter((v) => v.id !== s.id)
        : old.length < 5
          ? [...old, s]
          : old,
    );
  }
  const changeCharge = (field: ChargeField, value: number) => {
    setSaved(null);
    ({
      current: setCurrent,
      target: setTarget,
      efficiency: setEfficiency,
      power: setPower,
      parking: setParking,
    })[field](value);
  };
  return (
    <ComparisonStudio
      vehicle={active.vehicle}
      vehiclePending={active.isPending}
      vehicleError={active.error?.message}
      charge={{
        current,
        target,
        efficiency,
        power,
        parking,
        onChange: changeCharge,
      }}
      directory={{
        query,
        stations: stationQuery.data?.stations ?? [],
        loading: stationQuery.isPending,
        error: stationQuery.error?.message,
        offset,
        nextOffset: stationQuery.data?.pagination.next_offset ?? null,
        onQuery: setQuery,
        onSearch: () => {
          setSearch(query);
          setOffset(0);
        },
        onPage: setOffset,
        onRetry: () => {
          void stationQuery.refetch();
        },
      }}
      selection={{
        stations: selected,
        connectors,
        onToggle: toggle,
        onConnector: (station, connector) => {
          setSaved(null);
          setConnectors((old) => ({ ...old, [station.id]: connector }));
        },
      }}
      estimate={{
        result,
        saved,
        valid: valid.success,
        calculating: calculation.isPending,
        busy: actions.isPending,
        error: (calculation.error ?? actions.error)?.message,
        onCalculate: () => {
          setSaved(null);
          setNotice("");
          if (valid.success) calculation.mutate(valid.data);
        },
        onRecalculate: () => {
          if (saved) actions.mutate({ kind: "recalculate", id: saved.id });
        },
        onReturn: () => setSaved(null),
      }}
      saving={{
        name,
        onName: setName,
        onSave: () => actions.mutate({ kind: "save" }),
      }}
      history={{
        items: history.data?.comparisons ?? [],
        loading: history.isPending,
        error: history.error?.message,
        offset: savedOffset,
        nextOffset: history.data?.next_offset ?? null,
        deleting: remove,
        onOpen: (id) => actions.mutate({ kind: "load", id }),
        onDelete: (id) => setRemove(remove === id ? null : id),
        onConfirmDelete: (id) => actions.mutate({ kind: "delete", id }),
        onCancelDelete: () => setRemove(null),
        onPage: setSavedOffset,
        onRetry: () => {
          void history.refetch();
        },
      }}
      notice={notice}
      resultRef={resultAnchor}
    />
  );
}
