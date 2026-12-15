import { useEffect, useId, useRef, useState } from "react";
import { Check, LocateFixed, LoaderCircle, MapPin, Search } from "lucide-react";
import type { JourneyPoint } from "../../../shared/saferoute";
import { api } from "../../lib/api";
import { schedulePlaceSuggestions } from "./placeSuggestions";
import type { PlaceCache, SuggestionState } from "./placeSuggestions";

export function LocationField({
  title,
  point,
  onChange,
}: {
  title: string;
  point: JourneyPoint;
  onChange: (point: JourneyPoint) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const cache = useRef<PlaceCache>(new Map());
  const [focused, setFocused] = useState(false);
  const [composing, setComposing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [state, setState] = useState<SuggestionState>({
    query: "",
    status: "idle",
    places: [],
  });
  const query = point.label.trim();
  const selected = Number.isFinite(point.lat) && Number.isFinite(point.lon);
  useEffect(() => {
    if (!focused || selected || composing || dismissed) return;
    return schedulePlaceSuggestions(
      query,
      (q, signal) =>
        api<JourneyPoint[]>(`/saferoute/locations?q=${encodeURIComponent(q)}`, {
          signal,
        }),
      (next) => {
        setState(next);
        setActive(-1);
      },
      cache.current,
    );
  }, [query, selected, focused, composing, dismissed, attempt]);

  const show = focused && !selected && !composing && !dismissed;
  const current = state.query === query;
  const places = show && current ? state.places : [];
  const busy = show && current && state.status === "loading";
  const status = !show
    ? ""
    : query.length < 2
      ? ""
      : !current || state.status === "waiting" || busy
        ? "Finding places in India…"
        : state.status === "error"
          ? state.error
          : state.status === "success" && !places.length
            ? "No matches yet. Try a school, society, neighbourhood, landmark, street address, or nearby town."
            : places.length
              ? `${places.length} suggestions. Press Enter to choose the best match, or select a place below.`
              : "";

  function choose(place: JourneyPoint) {
    onChange(place);
    setLocationMessage("");
    setDismissed(true);
    setActive(-1);
    input.current?.focus();
  }
  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationMessage("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    setLocationMessage("Requesting a precise GPS position…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const accuracy = Math.max(0, Math.round(coords.accuracy));
        choose({
          label: `Current location · ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
          lat: coords.latitude,
          lon: coords.longitude,
        });
        setLocationMessage(
          accuracy > 500
            ? `Location set, accuracy about ±${accuracy} m. Try again in an open area for a closer fix.`
            : `Current location set · estimated accuracy ±${accuracy} m.`,
        );
        setLocating(false);
      },
      (error) => {
        setLocationMessage(
          error.code === error.PERMISSION_DENIED
            ? "Allow location access for AYAN in your browser, then try again."
            : error.code === error.TIMEOUT
              ? "GPS took too long. Move to an open area and try again."
              : "Your current position is unavailable. Check device location and try again.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }
  useEffect(() => {
    if (active >= 0)
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({
        block: "nearest",
      });
  }, [active, id]);

  return (
    <fieldset className="sr-location">
      <legend>
        <MapPin size={15} aria-hidden="true" />
        {title}
      </legend>
      <div className="sr-place-input">
        <Search className="sr-place-search-icon" size={18} aria-hidden="true" />
        <input
          ref={input}
          aria-label={`${title} place name`}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={places.length > 0}
          aria-controls={places.length ? `${id}-options` : undefined}
          aria-activedescendant={
            places[active] ? `${id}-option-${active}` : undefined
          }
          aria-describedby={`${id}-status`}
          aria-busy={busy}
          autoComplete="off"
          spellCheck={false}
          value={point.label}
          onFocus={() => {
            setFocused(true);
            setDismissed(false);
          }}
          onBlur={(e) => {
            if (e.relatedTarget?.getAttribute("role") !== "option")
              setFocused(false);
          }}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onChange={(e) => {
            setDismissed(false);
            setActive(-1);
            setLocationMessage("");
            onChange({ label: e.target.value, lat: NaN, lon: NaN });
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              setDismissed(true);
              setActive(-1);
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setDismissed(false);
              if (places.length)
                setActive((i) =>
                  e.key === "ArrowDown"
                    ? (i + 1) % places.length
                    : (i <= 0 ? places.length : i) - 1,
                );
            } else if (e.key === "Enter") {
              e.preventDefault();
              const choice = places[active] ?? places[0];
              if (choice) choose(choice);
              else if (state.status === "error") setAttempt((v) => v + 1);
            }
          }}
          placeholder={
            title === "Start"
              ? "Society, school, area or address"
              : "City, landmark, society or address"
          }
          maxLength={180}
        />
        {busy && (
          <LoaderCircle
            className="sr-place-spinner"
            size={17}
            aria-hidden="true"
          />
        )}
        {selected && (
          <Check className="sr-place-check" size={17} aria-hidden="true" />
        )}
      </div>
      {title === "Start" && (
        <button
          type="button"
          className="sr-place-current"
          onClick={useCurrentLocation}
          disabled={locating}
        >
          {locating ? (
            <LoaderCircle size={15} aria-hidden="true" />
          ) : (
            <LocateFixed size={15} aria-hidden="true" />
          )}
          {locating ? "Finding current location…" : "Use current location"}
        </button>
      )}
      <small className="sr-place-help">
        Search societies, schools, localities and addresses. Place coverage
        varies by area.
      </small>
      {places.length > 0 && (
        <ul
          className="sr-location-options"
          id={`${id}-options`}
          role="listbox"
          aria-label={`${title} suggestions`}
        >
          {places.map((place, index) => {
            const [name, ...context] = place.label.split(", ");
            return (
              <li
                key={`${place.lon},${place.lat},${place.label}`}
                role="presentation"
              >
                <button
                  type="button"
                  role="option"
                  aria-label={place.label}
                  id={`${id}-option-${index}`}
                  aria-selected={active === index}
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse") e.preventDefault();
                  }}
                  onBlur={(e) => {
                    if (
                      e.relatedTarget !== input.current &&
                      e.relatedTarget?.getAttribute("role") !== "option"
                    )
                      setFocused(false);
                  }}
                  onClick={() => choose(place)}
                >
                  <MapPin size={16} aria-hidden="true" />
                  <span>
                    <strong>{name}</strong>
                    {context.length > 0 && <small>{context.join(", ")}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p
        id={`${id}-status`}
        className="sr-place-status"
        role="status"
        aria-live="polite"
      >
        {locationMessage || status}
        {show &&
          current &&
          state.status === "error" &&
          " Press Enter to retry."}
      </p>
      {selected && (
        <p className="sr-location-selected">
          <MapPin size={12} aria-hidden="true" />
          {point.label || "Location selected"}
        </p>
      )}
    </fieldset>
  );
}
