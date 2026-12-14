import { useEffect, useId, useRef, useState } from "react";
import { Check, LoaderCircle, MapPin, Search } from "lucide-react";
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
            ? "No matches yet. Try the full city name or add a state."
            : places.length
              ? `${places.length} suggestions. Press Enter to choose the best match, or select a place below.`
              : "";

  function choose(place: JourneyPoint) {
    onChange(place);
    setDismissed(true);
    setActive(-1);
    input.current?.focus();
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
              ? "Where are you starting?"
              : "Where are you going?"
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
        {status}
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
