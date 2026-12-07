import {
  lazy,
  Suspense,
  useState,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Check,
  Clock,
  Heart,
  Info,
  LocateFixed,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
  ChevronDown,
  Globe2,
  PlugZap,
  Navigation,
  Map as MapIcon,
} from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import { api } from "../../lib/api";
import { discoveryPosition, locationFailure } from "../../lib/geolocation";
import { useActiveVehicle, useGarage, useGarageAction } from "../garage/data";
import { VehicleImage } from "../../components/VehicleImage";
import { operationalStatus } from "../../../shared/stations";
import type { Station, StationPin, Bounds } from "../../../shared/stations";
import { interfaces } from "../../../shared/ev/knowledge";
import { readStations, words } from "./data";
import type { StationPage } from "./data";
import StationDetails, { DiscoveryError } from "./StationDetails";
import NetworkCoverage from "./NetworkCoverage";
import "../garage/garage.css";
import "./stations.css";
import { useStationPins, useIndiaCoverage } from "./mapData";
import "./explorer.css";
import { searchIndianPlaces } from "./placeSearch";
import type { IndianPlace } from "../../../shared/places";
const StationMap = lazy(() => import("./StationMap"));
const initialFilters = {
  mode: "",
  connector: "",
  access: "",
  operator: "",
  min_power: "",
  max_power: "",
  status: "",
  compatibility: "all",
  sort: "distance",
  radius: "50",
  open_at: "",
};
function availability(s: Station, now: number) {
  const states = s.connectors.map((c) => operationalStatus(c, now));
  return states.includes("AVAILABLE")
    ? "AVAILABLE"
    : states.includes("UNAVAILABLE")
      ? "UNAVAILABLE"
      : states.includes("STALE")
        ? "STALE"
        : "UNKNOWN";
}
export default function ChargeReady() {
  const { session } = useAuth(),
    active = useActiveVehicle(),
    garage = useGarage(),
    vehicleAction = useGarageAction(),
    client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const inWorkspace = useLocation().pathname.startsWith("/app/");
  const PageRoot = inWorkspace ? "section" : "main";
  const [q, setQ] = useState(() => params.get("q")?.slice(0, 80) ?? ""),
    [query, setQuery] = useState(() => params.get("q")?.slice(0, 80) ?? ""),
    [filters, setFilters] = useState(initialFilters);
  const [sheetOpen, setSheetOpen] = useState(false),
    [advanced, setAdvanced] = useState(false),
    [cameraVersion, setCameraVersion] = useState(0);
  const [location, setLocation] = useState<{ lat: number; lon: number } | null>(
      null,
    ),
    [bounds, setBounds] = useState<Bounds | null>(null),
    [area, setArea] = useState<Bounds | null>(null);
  const [notice, setNotice] = useState(""),
    [online, setOnline] = useState(navigator.onLine),
    [locating, setLocating] = useState(false),
    [offset, setOffset] = useState(0),
    [history, setHistory] = useState<number[]>([]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const [placeId, setPlaceId] = useState<string | null>(null),
    [placeLabel, setPlaceLabel] = useState(""),
    [findingPlace, setFindingPlace] = useState(!!params.get("q")),
    [suggestions, setSuggestions] = useState<IndianPlace[]>([]),
    [suggestionsOpen, setSuggestionsOpen] = useState(false),
    [suggestionIndex, setSuggestionIndex] = useState(-1);
  const placeRequest = useRef(0);
  useEffect(
    () => () => {
      placeRequest.current++;
    },
    [],
  );
  const [savedOnly, setSavedOnly] = useState(false),
    [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const selected = params.get("station");
  const [showCoverage, setShowCoverage] = useState(false);
  const choose = useCallback(
    (s: StationPin) =>
      setParams(
        (p) => {
          p.set("station", s.id);
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );
  const onArea = useCallback((b: Bounds) => setArea(b), []);
  const resetPage = () => {
    setOffset(0);
    setHistory([]);
  };
  const update = (name: keyof typeof initialFilters, value: string) => {
    setFilters((f) => ({ ...f, [name]: value }));
    resetPage();
  };
  const search = new URLSearchParams({
    q: query,
    offset: String(offset),
    limit: "25",
    country: "IN",
    sort: active.vehicle
      ? filters.sort
      : filters.sort === "compatibility"
        ? "distance"
        : filters.sort,
    compatibility: active.vehicle ? filters.compatibility : "all",
    radius: filters.radius,
  });
  for (const name of [
    "mode",
    "connector",
    "access",
    "operator",
    "min_power",
    "max_power",
    "status",
  ] as const)
    if (filters[name]) search.set(name, filters[name]);
  if (filters.open_at) {
    const t = new Date(filters.open_at);
    if (Number.isFinite(t.getTime())) search.set("open_at", t.toISOString());
  }
  if (bounds)
    for (const [k, v] of Object.entries(bounds)) search.set(k, String(v));
  else if (location) {
    search.set("lat", String(location.lat));
    search.set("lon", String(location.lon));
  }
  if (session && active.vehicle) search.set("vehicle_id", active.vehicle.id);
  if (placeId !== null && location && !bounds)
    search.set("place_id", String(placeId));
  if (savedOnly && session) search.set("favorites", "true");
  const list = useQuery({
    queryKey: ["stations", session?.user.id, search.toString()],
    queryFn: ({ signal }) =>
      readStations<StationPage>("/stations?" + search, !!session, { signal }),
    staleTime: 30000,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    enabled: !findingPlace,
  });
  const info = useQuery({
    queryKey: ["station-provider-info"],
    queryFn: () =>
      readStations<{ provider_configured: boolean }>("/stations/filters"),
    staleTime: 300000,
  });
  const operators = useQuery({
    queryKey: ["station-operators"],
    queryFn: () =>
      readStations<{ id: string; name: string }[]>("/stations/operators"),
    staleTime: 300000,
  });
  const rows = list.data?.stations ?? [];
  const pins = useStationPins(
    search,
    !findingPlace,
    !!session,
    session?.user.id,
    filters.status
      ? (list.data?.operator_feed?.checked_at ??
          list.data?.coverage?.checked_at)
      : list.data?.coverage?.checked_at,
  );
  const india = useIndiaCoverage();
  const national = !location && !bounds;
  const cityLabel = bounds
    ? "This map area"
    : location
      ? placeLabel || "Near you"
      : query || "Across India";
  const activeFilterCount = [
    filters.connector,
    filters.access,
    filters.operator,
    filters.min_power,
    filters.max_power,
    filters.status,
    filters.open_at,
    filters.compatibility !== "all" ? filters.compatibility : "",
  ].filter(Boolean).length;
  const selectArea = () => {
    if (!area) return;
    placeRequest.current++;
    setFindingPlace(false);
    setLocating(false);
    setSuggestionsOpen(false);
    setPlaceId(null);
    setBounds(area);
    setLocation(null);
    setQuery("");
    setQ("");
    setNotice("Charging locations in the area shown on the map.");
    setParams(
      (p) => {
        p.delete("q");
        p.delete("place");
        p.delete("station");
        return p;
      },
      { replace: true },
    );
    resetPage();
    setSheetOpen(true);
  };
  async function findCity(text: string, selectedPlace?: IndianPlace) {
    const request = ++placeRequest.current;
    setSheetOpen(true);
    if (!selectedPlace && text.trim().length < 3) {
      setFindingPlace(false);
      setLocating(false);
      setNotice("Enter a city or town name with at least three characters.");
      return;
    }
    setFindingPlace(true);
    setSuggestionsOpen(false);
    setSuggestionIndex(-1);
    setNotice("");
    setLocating(false);
    try {
      const matches = selectedPlace
        ? [selectedPlace]
        : await searchIndianPlaces(text);
      const preferred = params.get("place");
      const place =
        selectedPlace ??
        matches.find((p) => String(p.id) === preferred) ??
        matches[0];
      if (request !== placeRequest.current) return;
      setSuggestions(matches);
      setBounds(null);
      resetPage();
      if (place) {
        setLocation({ lat: place.lat, lon: place.lon });
        setPlaceLabel(place.name);
        setPlaceId(place.id);
        setQuery("");
        setQ(place.name);
        setNotice(
          `Charging locations near ${[place.name, place.state].filter(Boolean).join(", ")}.`,
        );
        setParams(
          (p) => {
            p.set(
              "q",
              [place.name, place.state].filter(Boolean).join(", ").slice(0, 80),
            );
            p.set("place", String(place.id));
            p.delete("station");
            return p;
          },
          { replace: true },
        );
      } else {
        setLocation(null);
        setPlaceId(null);
        setQuery(text.trim());
        if (text.trim())
          setNotice(
            "Try the city name or a nearby town. You can also select a place from the search suggestions.",
          );
      }
    } catch {
      if (request === placeRequest.current) {
        setQuery(text.trim());
        setLocation(null);
        setPlaceId(null);
        setNotice("City search could not load. Please try again.");
      }
    } finally {
      if (request === placeRequest.current) setFindingPlace(false);
    }
  }
  useEffect(() => {
    const city = params.get("q");
    if (city) void findCity(city);
    // URL entry is resolved once; station selection updates the same URL later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = useMutation({
    mutationFn: ({ id, remove }: { id: string; remove: boolean }) =>
      api("/favorites/stations" + (remove ? "/" + id : ""), {
        method: remove ? "DELETE" : "POST",
        ...(!remove ? { body: JSON.stringify({ station_id: id }) } : {}),
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["stations"] }),
        client.invalidateQueries({ queryKey: ["station-pins"] }),
        client.invalidateQueries({ queryKey: ["station-detail"] }),
        client.invalidateQueries({ queryKey: ["station-favorites"] }),
      ]),
  });
  const locate = () => {
    setSheetOpen(true);
    if (!window.isSecureContext || !navigator.geolocation) {
      setNotice(
        "Device location needs HTTPS and browser location support. Search a city or address manually.",
      );
      return;
    }
    setLocating(true);
    const locationRequest = ++placeRequest.current;
    setFindingPlace(false);
    setSuggestionsOpen(false);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (locationRequest !== placeRequest.current) return;
        const fix = discoveryPosition(p);
        if (!fix) {
          setLocating(false);
          setNotice(
            "Your device returned an old or imprecise location. Retry in an open area or search a city.",
          );
          return;
        }
        setLocation({ lat: fix.lat, lon: fix.lon });
        setPlaceLabel("Near you");
        setPlaceId(null);
        setBounds(null);
        setQuery("");
        setQ("");
        setParams(
          (p) => {
            p.delete("q");
            p.delete("place");
            p.delete("station");
            return p;
          },
          { replace: true },
        );
        resetPage();
        setLocating(false);
        setSheetOpen(true);
        setNotice(
          `Searching near your device. Location accuracy: approximately ${Math.max(1, Math.round(fix.accuracy))} m.`,
        );
      },
      (failure) => {
        if (locationRequest !== placeRequest.current) return;
        setLocating(false);
        setNotice(locationFailure(failure.code));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };
  const reset = () => {
    placeRequest.current++;
    setFindingPlace(false);
    setLocating(false);
    setNotice("");
    setSuggestions([]);
    setSuggestionsOpen(false);
    setParams(
      (p) => {
        p.delete("q");
        p.delete("place");
        p.delete("station");
        return p;
      },
      { replace: true },
    );
    setCameraVersion((v) => v + 1);
    setFilters(initialFilters);
    setLocation(null);
    setPlaceId(null);
    setBounds(null);
    setQ("");
    setQuery("");
    resetPage();
  };
  return (
    <PageRoot
      className="cr-explorer"
      data-sheet-open={sheetOpen}
      aria-label="Find EV charging stations"
    >
      {!inWorkspace && (
        <a
          className="skip-link"
          href="#charger-results"
          onClick={() => setSheetOpen(true)}
        >
          Skip to charging results
        </a>
      )}
      <div className="ce-map-stage">
        <Suspense
          fallback={
            <div className="ce-map-start" role="status">
              <Globe2 size={32} /> Opening your charging map…
            </div>
          }
        >
          <StationMap
            stations={pins.pins}
            selectedId={selected}
            visible
            center={location}
            national={national}
            searchKey={`${placeId ?? ""}:${query}:${location?.lat ?? ""}:${location?.lon ?? ""}:${cameraVersion}:${!pins.hasNextPage}`}
            onSelect={choose}
            onArea={onArea}
          />
        </Suspense>
      </div>

      <div className="ce-search-dock">
        <div className="ce-search-heading">
          <div>
            <span className="ce-eyebrow">
              <i /> AYAN / CHARGEREADY
            </span>
            <h1>Find your next charge.</h1>
          </div>
          {!inWorkspace && (
            <Link
              to={session ? "/app" : "/"}
              className="ce-icon-button"
              aria-label="Back to AYAN"
            >
              <ArrowUpRight size={19} />
            </Link>
          )}
        </div>
        <form
          className="ce-city-form"
          onSubmit={(e) => {
            e.preventDefault();
            void findCity(
              q,
              suggestionIndex >= 0 ? suggestions[suggestionIndex] : undefined,
            );
          }}
        >
          <Search size={19} aria-hidden="true" />
          <input
            aria-label="Search a city or town in India"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="india-place-options"
            aria-expanded={suggestionsOpen && suggestions.length > 0}
            aria-activedescendant={
              suggestionsOpen && suggestionIndex >= 0
                ? `india-place-${suggestionIndex}`
                : undefined
            }
            enterKeyHint="search"
            value={q}
            maxLength={80}
            placeholder="Which city are you heading to?"
            onChange={(e) => {
              placeRequest.current++;
              setFindingPlace(false);
              setLocating(false);
              setQ(e.target.value);
              setSuggestions([]);
              setSuggestionsOpen(false);
              setSuggestionIndex(-1);
            }}
            onFocus={() => setSuggestionsOpen(true)}
            onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSuggestionsOpen(false);
              if (e.key === "ArrowDown" && suggestions.length) {
                e.preventDefault();
                setSuggestionsOpen(true);
                setSuggestionIndex((i) =>
                  Math.min(suggestions.length - 1, i + 1),
                );
              }
              if (e.key === "ArrowUp" && suggestions.length) {
                e.preventDefault();
                setSuggestionIndex((i) => Math.max(0, i - 1));
              }
            }}
          />
          <button
            type="submit"
            aria-label={findingPlace ? "Finding city" : "Find chargers"}
            disabled={findingPlace}
          >
            <ArrowUpRight size={20} />
          </button>
          {suggestionsOpen && suggestions.length > 0 && (
            <ul
              className="ce-city-options"
              id="india-place-options"
              role="listbox"
              aria-label="Cities and towns"
            >
              {suggestions.map((place, index) => (
                <li
                  key={place.id}
                  role="option"
                  id={`india-place-${index}`}
                  aria-selected={index === suggestionIndex}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void findCity(place.name, place)}
                  >
                    <MapPin size={17} />
                    <span>
                      <strong>{place.name}</strong>
                      <small>
                        {[place.district, place.state]
                          .filter((v, i, a) => v && a.indexOf(v) === i)
                          .join(", ")}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
        <div className="ce-quick-filters" aria-label="Charger type">
          {[
            ["", "All chargers"],
            ["DC", "DC"],
            ["AC", "AC"],
            ["SWAP", "Swap"],
          ].map(([value, label]) => (
            <button
              key={value}
              aria-pressed={filters.mode === value}
              onClick={() => update("mode", value)}
            >
              {label}
            </button>
          ))}
          <button
            className="ce-filter-trigger"
            aria-expanded={advanced}
            aria-controls="ce-filters"
            onClick={() => {
              setAdvanced(!advanced);
              setSheetOpen(true);
            }}
          >
            <SlidersHorizontal size={15} />
            <span>
              Filters{activeFilterCount ? ` (${activeFilterCount})` : ""}
            </span>
          </button>
        </div>
      </div>

      <div className="ce-map-heading">
        <MapPin size={16} />
        <span>
          {national ? "Charging across India" : `Charging in ${cityLabel}`}
          <small>
            {pins.pins.length.toLocaleString("en-IN")} mapped locations
            {pins.isFetching || pins.hasNextPage ? " · loading more" : ""}
          </small>
        </span>
      </div>
      <div className="ce-map-actions">
        <button
          className="ce-area-button"
          onClick={selectArea}
          disabled={!area || findingPlace || list.isFetching}
        >
          <Search size={15} /> Search this area
        </button>
        <button
          className="ce-icon-button"
          onClick={reset}
          aria-label="Show all India"
          title="Show all India"
        >
          <Globe2 size={20} />
        </button>
        <button
          className="ce-icon-button"
          onClick={locate}
          disabled={locating}
          aria-label="Use my location"
          title="Use my location"
        >
          <LocateFixed size={20} />
        </button>
      </div>

      <aside
        id="charger-results"
        tabIndex={-1}
        className="ce-results-sheet"
        data-expanded={sheetOpen}
        aria-label="Charging station results"
      >
        <header className="ce-results-header">
          <div>
            <span className="ce-eyebrow">YOUR CHARGING OPTIONS</span>
            <h2>{cityLabel}</h2>
            <small>
              {findingPlace
                ? "Finding your city…"
                : list.isFetching ||
                    (national &&
                      !rows.length &&
                      !india.isError &&
                      (india.isFetching || india.hasNextPage))
                  ? "Finding charging locations…"
                  : `${rows.length} locations${list.data?.pagination.next_offset != null ? " on this page" : " found"}`}
              {location ? ` · within ${filters.radius} km` : ""}
            </small>
          </div>
          <button
            className="ce-sheet-toggle ce-icon-button"
            aria-label={sheetOpen ? "Show more map" : "Show charging locations"}
            aria-expanded={sheetOpen}
            aria-controls="ce-result-content"
            onClick={() => setSheetOpen(!sheetOpen)}
          >
            {sheetOpen ? <MapIcon size={19} /> : <ChevronDown size={20} />}
          </button>
          {session && (
            <button
              className={
                "ce-icon-button ce-favorites-toggle " +
                (savedOnly ? "is-active" : "")
              }
              aria-label={
                savedOnly ? "Show all stations" : "Show saved stations"
              }
              aria-pressed={savedOnly}
              onClick={() => {
                setSavedOnly(!savedOnly);
                resetPage();
              }}
            >
              <Heart size={18} fill={savedOnly ? "currentColor" : "none"} />
            </button>
          )}
        </header>
        <div className="ce-results-scroll" id="ce-result-content">
          <div className="ce-vehicle-chip">
            <VehicleImage vehicle={active.vehicle} decorative />
            {session && garage.data?.vehicles.length ? (
              <label>
                <span>YOUR EV</span>
                <select
                  aria-label="Selected EV"
                  value={active.vehicle?.id ?? ""}
                  disabled={vehicleAction.isPending}
                  onChange={(e) => {
                    vehicleAction.mutate({
                      id: e.target.value,
                      action: "active",
                    });
                    resetPage();
                  }}
                >
                  <option value="" disabled>
                    Choose your EV
                  </option>
                  {active.vehicle &&
                    !garage.data.vehicles.some(
                      (v) => v.id === active.vehicle?.id,
                    ) && (
                      <option value={active.vehicle.id}>
                        {active.vehicle.nickname || active.vehicle.model}
                      </option>
                    )}
                  {garage.data.vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.nickname || `${v.manufacturer} ${v.model}`}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <Link to={session ? "/app/garage/new" : "/auth/sign-in"}>
                {session
                  ? "Add your EV for a charging match"
                  : "Sign in to match your EV"}
                <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
          {advanced && (
            <div className="ce-filters" id="ce-filters">
              <header>
                <strong>Make it your kind of charge</strong>
                <button
                  className="ce-icon-button"
                  aria-label="Close filters"
                  onClick={() => setAdvanced(false)}
                >
                  <X size={17} />
                </button>
              </header>
              <label>
                Plug type
                <select
                  value={filters.connector}
                  onChange={(e) => update("connector", e.target.value)}
                >
                  <option value="">All plugs</option>
                  {interfaces.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Charging network
                <select
                  value={filters.operator}
                  onChange={(e) => update("operator", e.target.value)}
                >
                  <option value="">All networks</option>
                  {operators.data?.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ce-filter-grid">
                <label>
                  Search radius
                  <select
                    value={filters.radius}
                    onChange={(e) => update("radius", e.target.value)}
                  >
                    {[5, 10, 25, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n} km
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Access
                  <select
                    value={filters.access}
                    onChange={(e) => update("access", e.target.value)}
                  >
                    <option value="">All locations</option>
                    <option value="public">Public</option>
                    <option value="restricted">Restricted</option>
                    <option value="unknown">Not listed</option>
                  </select>
                </label>
              </div>
              <label>
                Vehicle compatibility
                <select
                  value={active.vehicle ? filters.compatibility : "all"}
                  disabled={!active.vehicle}
                  onChange={(e) => update("compatibility", e.target.value)}
                >
                  <option value="all">Include all matches</option>
                  <option value="compatible">Verified compatible only</option>
                  <option value="not_incompatible">
                    Compatible or uncertain
                  </option>
                  <option value="unknown">Unknown compatibility</option>
                </select>
              </label>
              <div className="ce-filter-grid">
                <label>
                  Minimum kW
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    placeholder="Any"
                    value={filters.min_power}
                    onChange={(e) => update("min_power", e.target.value)}
                  />
                </label>
                <label>
                  Maximum kW
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    placeholder="Any"
                    value={filters.max_power}
                    onChange={(e) => update("max_power", e.target.value)}
                  />
                </label>
              </div>
              <label>
                Operating status
                <select
                  value={filters.status}
                  onChange={(e) => update("status", e.target.value)}
                >
                  <option value="">All, including unknown</option>
                  <option value="AVAILABLE">
                    Recent authorized availability
                  </option>
                  <option value="UNAVAILABLE">Recently unavailable</option>
                  <option value="UNKNOWN">Unknown</option>
                  <option value="STALE">Stale observation</option>
                </select>
              </label>
              <label>
                Open at (documented hours)
                <input
                  type="datetime-local"
                  value={filters.open_at}
                  onChange={(e) => update("open_at", e.target.value)}
                />
              </label>
              <button
                className="ce-text-button"
                onClick={() => {
                  setFilters(initialFilters);
                  resetPage();
                }}
              >
                Reset filters
              </button>
            </div>
          )}
          {notice && (
            <p className="ce-notice" role="status">
              {notice}
            </p>
          )}
          {!online && (
            <p className="ce-notice" role="status">
              You are offline. Previously loaded locations may be out of date.
              Reconnect to refresh them.
            </p>
          )}
          {list.data && list.isError && (
            <p className="ce-notice" role="status">
              Refresh failed. Showing the last retrieved results; confirm
              current details with the operator.
            </p>
          )}
          {list.data?.coverage?.state === "unavailable" && (
            <p className="ce-notice" role="status">
              {list.data.coverage.message}
            </p>
          )}
          {active.error && session && <DiscoveryError error={active.error} />}
          {vehicleAction.error && (
            <DiscoveryError error={vehicleAction.error} />
          )}
          {list.error && (
            <DiscoveryError error={list.error} retry={() => list.refetch()} />
          )}
          {save.error && <DiscoveryError error={save.error} />}
          {pins.error && (
            <p className="ce-notice">
              Map locations could not finish loading.{" "}
              <button
                className="ce-text-button"
                onClick={() => void pins.refetch()}
              >
                Retry map data
              </button>
            </p>
          )}
          <div className="ce-list-controls">
            <span>
              {savedOnly ? "Saved locations" : "Available directory records"}
            </span>
            <select
              aria-label="Sort stations"
              value={filters.sort}
              onChange={(e) => update("sort", e.target.value)}
            >
              <option value="distance">Nearest / location</option>
              <option value="power">Highest power</option>
              <option value="freshness">Recently updated</option>
              <option value="compatibility" disabled={!active.vehicle}>
                Vehicle match
              </option>
            </select>
          </div>
          {findingPlace || list.isPending ? (
            <div className="ce-loading" role="status">
              <PlugZap size={26} />
              <strong>Finding your next charge…</strong>
              <span>Loading real source information.</span>
            </div>
          ) : (
            rows.map((s) => {
              const modes = [
                ...new Set(s.connectors.map((c) => c.mode).filter(Boolean)),
              ];
              const power = Math.max(
                0,
                ...s.connectors.map((c) => c.power_kw ?? 0),
              );
              const state = availability(s, clock);
              return (
                <article
                  key={s.id}
                  className={
                    "ce-station " + (selected === s.id ? "is-selected" : "")
                  }
                >
                  <div className="ce-station-top">
                    <span className="ce-station-icon">
                      <PlugZap size={21} />
                    </span>
                    <div>
                      <span className="ce-network">
                        {s.operator_name || "Charging location"}
                      </span>
                      <button
                        className="ce-station-name"
                        onClick={() => choose(s)}
                      >
                        <h3>{s.name}</h3>
                      </button>
                    </div>
                    {session && (
                      <button
                        className="ce-icon-button ce-save"
                        aria-label={
                          (s.is_favorite
                            ? "Remove favorite "
                            : "Save favorite ") + s.name
                        }
                        disabled={save.isPending}
                        onClick={() =>
                          save.mutate({ id: s.id, remove: !!s.is_favorite })
                        }
                      >
                        <Heart
                          size={17}
                          fill={s.is_favorite ? "currentColor" : "none"}
                        />
                      </button>
                    )}
                  </div>
                  <p className="ce-address">
                    <MapPin size={13} />
                    <span>
                      {[s.address, s.city].filter(Boolean).join(", ") ||
                        "View source for address details"}
                    </span>
                  </p>
                  <div className="ce-equipment">
                    {modes.map((mode) => (
                      <span key={mode} data-mode={mode}>
                        {mode === "DC"
                          ? "DC"
                          : mode === "SWAP"
                            ? "Battery swap"
                            : mode}
                      </span>
                    ))}
                    {power > 0 && <span>Up to {power} kW</span>}
                    {!modes.length && <span>Plug details not listed</span>}
                    {s.distance_km != null && (
                      <small title="Approximate straight-line distance, not road distance">
                        {s.distance_km.toFixed(1)} km away
                      </small>
                    )}
                  </div>
                  {s.assessment && (
                    <p className="ce-match">
                      {s.assessment.technical_status === "COMPATIBLE" ? (
                        <Check size={13} />
                      ) : (
                        <Info size={13} />
                      )}
                      {s.assessment.technical_status === "COMPATIBLE"
                        ? "Verified match for your EV"
                        : s.assessment.technical_status === "INCOMPATIBLE"
                          ? "Does not match your EV"
                          : "Check plug compatibility before travel"}
                    </p>
                  )}
                  <div className="ce-station-bottom">
                    <span className="ce-live-note">
                      <Clock size={12} />
                      {state === "UNKNOWN"
                        ? "Live status not confirmed"
                        : `${words(state)} evidence`}
                    </span>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Directions to ${s.name}`}
                    >
                      Directions <Navigation size={13} />
                    </a>
                  </div>
                  <div className="ce-station-links">
                    <button
                      className="ce-text-button"
                      onClick={() => choose(s)}
                    >
                      Station details <ArrowUpRight size={13} />
                    </button>
                    {session && (
                      <Link to={`/app/compare?station=${s.id}`}>
                        Compare costs <ArrowUpRight size={13} />
                      </Link>
                    )}
                  </div>
                </article>
              );
            })
          )}
          {!findingPlace && !list.isPending && !list.error && !rows.length && (
            <div className="ce-empty">
              <MapPin size={32} />
              <h3>
                {list.data?.coverage?.state === "updating"
                  ? "Locations are being updated"
                  : national &&
                      !savedOnly &&
                      !india.isError &&
                      (india.isFetching || india.hasNextPage)
                    ? "Loading India's charging directory."
                    : "Let’s look a little further."}
              </h3>
              <p>
                {savedOnly
                  ? "Save a location to find it here."
                  : national &&
                      !india.isError &&
                      (india.isFetching || india.hasNextPage)
                    ? "Real source locations will appear as they load. You can search a city now."
                    : "No matching source records yet. Clear filters or widen the search; other charging locations may exist."}
              </p>
              {location && Number(filters.radius) < 50 && (
                <button
                  className="ce-primary"
                  onClick={() => update("radius", "50")}
                >
                  Search within 50 km <ArrowUpRight size={15} />
                </button>
              )}
              <button
                className="ce-text-button"
                onClick={() => {
                  reset();
                  setSavedOnly(false);
                }}
              >
                Show all India
              </button>
            </div>
          )}
          <div className="ce-pagination">
            <button
              disabled={!history.length || list.isFetching}
              onClick={() => {
                const h = [...history];
                setOffset(h.pop() ?? 0);
                setHistory(h);
              }}
            >
              Previous
            </button>
            <span>Page {history.length + 1}</span>
            <button
              disabled={
                list.data?.pagination.next_offset == null || list.isFetching
              }
              onClick={() => {
                setHistory((h) => [...h, offset]);
                setOffset(list.data!.pagination.next_offset!);
              }}
            >
              Next <ArrowUpRight size={13} />
            </button>
          </div>
          <details className="ce-coverage-note">
            <summary>About these charging locations</summary>
            <p>
              {india.isError
                ? "Nationwide source updates paused; saved locations remain searchable."
                : india.hasNextPage || india.isFetching
                  ? "Loading more licensed India-wide source records in the background."
                  : "Locations are from the available Open Charge Map directory."}{" "}
              Coverage may omit chargers or networks. Directory records do not
              confirm live availability or current prices. VDYUT's own operator
              feed adds timestamped status and supported tariffs for its
              stations; these expire when updates cannot be obtained.
            </p>
            {(list.data?.coverage?.limited || pins.limited) && (
              <p>
                This area has a bounded source batch; more locations may exist.
              </p>
            )}
            <p>
              Places: Photon /{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap contributors
              </a>
              . Station attribution and timestamps are in each station’s
              details.
            </p>
            {info.data?.provider_configured === false && (
              <p>The charging source key is not configured.</p>
            )}
          </details>
          <button
            className="ce-coverage-button"
            type="button"
            onClick={() => setShowCoverage(true)}
          >
            Data coverage
          </button>
        </div>
      </aside>
      <div className="ce-map-legend">
        <span />
        <span>
          {india.isError
            ? "Saved charging locations"
            : india.hasNextPage || india.isFetching
              ? "Updating India’s charging directory"
              : "Sourced charging locations"}
          <small>Confirm live status with the operator</small>
        </span>
      </div>
      {showCoverage && (
        <NetworkCoverage onClose={() => setShowCoverage(false)} />
      )}
      {selected && (
        <StationDetails
          id={selected}
          vehicleId={active.vehicle?.id}
          assessmentAt={filters.open_at}
          authenticated={!!session}
          userId={session?.user.id}
          onClose={() =>
            setParams(
              (p) => {
                p.delete("station");
                return p;
              },
              { replace: true },
            )
          }
          onSave={(id, remove) => save.mutate({ id, remove })}
          saving={save.isPending}
        />
      )}
    </PageRoot>
  );
}
