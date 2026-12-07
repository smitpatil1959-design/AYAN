import { useState, useRef, useEffect, useCallback, useId } from "react";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  CameraOff,
  ArrowUpRight,
  Check,
  X,
  LayoutGrid,
  Bike,
  CarFront,
  Truck,
  SlidersHorizontal,
  PlugZap,
  Route,
  Plus,
} from "lucide-react";
import {
  manufacturerTabs,
  searchVehicles,
  vehiclePhotoFor,
  vehicleDatabase,
} from "./vehicleImages";
import type { EVVehicleEntry } from "./vehicleImages";
import type { Category } from "../../../shared/ev/contracts";
import { VehicleIcon } from "./VehicleIcon";
import { VehicleImage } from "../../components/VehicleImage";
import "./vehicleBrowser.css";

interface VehicleBrowserProps {
  categories: Category[];
  selectedCategory: string;
  initialSelectedVehicleId?: string;
  onSelectCategory: (categoryId: string) => void;
  onSelectVehicle: (entry: EVVehicleEntry) => void;
  custom: boolean;
  onCustomChange: (custom: boolean) => void;
  onContinue: () => void;
}
const familyFilters = [
  {
    key: "",
    label: "All Vehicles",
    detail: "Every kind of electric",
    icon: LayoutGrid,
  },
  {
    key: "two_wheeler",
    label: "2 Wheeler",
    detail: "Scooters, bikes & cycles",
    icon: Bike,
  },
  {
    key: "three_wheeler",
    label: "3 Wheeler",
    detail: "Passenger & cargo EVs",
    icon: CarFront,
  },
  {
    key: "four_wheeler",
    label: "4 Wheeler",
    detail: "Cars, SUVs & more",
    icon: CarFront,
  },
  {
    key: "commercial",
    label: "Commercial",
    detail: "Vans, buses & trucks",
    icon: Truck,
  },
];
const pageSize = 9;
const namedModels = vehicleDatabase.filter(
  (v) => v.id !== "two-wheeler-generic",
);
const brandCount = new Set(namedModels.map((v) => v.manufacturer)).size;

export function VehicleBrowser({
  categories,
  selectedCategory,
  initialSelectedVehicleId = "",
  onSelectCategory,
  onSelectVehicle,
  custom,
  onCustomChange,
  onContinue,
}: VehicleBrowserProps) {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("All");
  const [familyFilter, setFamilyFilter] = useState("");
  const [sort, setSort] = useState("catalogue");
  const [page, setPage] = useState(0);
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    initialSelectedVehicleId,
  );
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const tabsRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const searchId = useId();
  const customCategoryId = useId();
  const checkScroll = useCallback(() => {
    const el = tabsRef.current;
    if (el) {
      setCanScrollLeft(el.scrollLeft > 2);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    }
  }, []);
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const observer = new ResizeObserver(checkScroll);
    observer.observe(el);
    checkScroll();
    el.addEventListener("scroll", checkScroll, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", checkScroll);
    };
  }, [checkScroll, custom]);
  const filtered = searchVehicles(
    search,
    activeTab,
    familyFilter || undefined,
  ).filter((v) => v.id !== "two-wheeler-generic");
  const ordered =
    sort === "name"
      ? [...filtered].sort((a, b) => a.name.localeCompare(b.name))
      : filtered;
  const pages = Math.max(1, Math.ceil(ordered.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const visible = ordered.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const selected = vehicleDatabase.find((v) => v.id === selectedVehicleId);
  const hasFilters = Boolean(search || activeTab !== "All" || familyFilter);
  const reset = () => {
    setSearch("");
    setActiveTab("All");
    setFamilyFilter("");
    setPage(0);
  };
  const changePage = (next: number) => {
    setPage(next);
    resultsRef.current?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  return (
    <div
      className="vb-browser vb-browser--contained"
      data-entry-mode={custom ? "custom" : "browse"}
    >
      <header className="vb-header">
        <div className="vb-intro">
          <span className="vb-eyebrow">
            <span /> YOUR ELECTRIC, YOUR WAY
          </span>
          <h2 className="vb-title">Select your vehicle</h2>
          <p className="vb-subtitle">
            A daily companion. A new adventure. Find the electric you call
            yours.
          </p>
          <div className="vb-collection-stats">
            <span>
              <strong>{namedModels.length}</strong> models to explore
            </span>
            <span>
              <strong>{brandCount}</strong> brands
            </span>
            <span>Every kind of EV</span>
          </div>
        </div>
        <div className="vb-connection-card">
          <div className="vb-connection-top">
            <span>ONE EV. ALL OF AYAN.</span>
            <ArrowUpRight size={20} />
          </div>
          <div className="vb-connection-icons" aria-hidden="true">
            <CarFront />
            <i />
            <PlugZap />
            <i />
            <Route />
          </div>
          <p>
            Your garage is where better
            <br />
            charging and journeys begin.
          </p>
        </div>
      </header>
      <div className="vb-layout">
        <aside className="vb-sidebar" aria-label="Vehicle filters">
          <div className="vb-filter-heading">
            <SlidersHorizontal size={15} />
            <span>Find your fit</span>
          </div>
          <div
            className="vb-family-filters"
            role="group"
            aria-label="Vehicle type filters"
          >
            {familyFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`vb-family-pill ${familyFilter === f.key ? "active" : ""}`}
                aria-pressed={familyFilter === f.key}
                aria-label={f.label}
                onClick={() => {
                  setFamilyFilter(f.key);
                  setActiveTab("All");
                  setPage(0);
                }}
              >
                {f.key === "three_wheeler" ? (
                  <VehicleIcon category="rickshaw" size={19} />
                ) : (
                  <f.icon size={19} />
                )}
                <span className="vb-family-copy">
                  <strong>{f.label}</strong>
                  <small>{f.detail}</small>
                </span>
                <span className="vb-family-count">
                  {
                    namedModels.filter((v) => !f.key || v.family === f.key)
                      .length
                  }
                </span>
              </button>
            ))}
          </div>
          <div className="vb-custom-card">
            <span className="vb-custom-symbol">
              <Plus size={20} />
            </span>
            <h3>Something different?</h3>
            <p>Your EV belongs here, even if it isn’t in the collection.</p>
            <label className="vb-entry-choice">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => onCustomChange(e.target.checked)}
              />
              <span>
                My vehicle is missing / I want to enter my own specifications
              </span>
            </label>
          </div>
        </aside>
        <div className="vb-results" ref={resultsRef}>
          {!custom && (
            <>
              <div className="vb-toolbar">
                <div className="vb-search">
                  <Search
                    size={20}
                    className="vb-search-icon"
                    aria-hidden="true"
                  />
                  <label className="visually-hidden" htmlFor={searchId}>
                    Search vehicles
                  </label>
                  <input
                    id={searchId}
                    type="search"
                    placeholder="Search for vehicle name"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(0);
                    }}
                    className="vb-search-input"
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="Clear vehicle search"
                      onClick={() => {
                        setSearch("");
                        setPage(0);
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                <label className="vb-sort">
                  <span>Sort by</span>
                  <select
                    aria-label="Sort vehicles"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="catalogue">Catalogue order</option>
                    <option value="name">Model A–Z</option>
                  </select>
                </label>
              </div>
              <div className="vb-tabs-wrapper">
                {canScrollLeft && (
                  <button
                    type="button"
                    className="vb-tab-scroll vb-tab-scroll-left"
                    aria-label="Scroll brands left"
                    onClick={() =>
                      tabsRef.current?.scrollBy({
                        left: -240,
                        behavior: "smooth",
                      })
                    }
                  >
                    <ChevronLeft size={16} />
                  </button>
                )}
                <div
                  className="vb-tabs"
                  ref={tabsRef}
                  role="group"
                  aria-label="Vehicle brands"
                >
                  {manufacturerTabs.map((brand) => (
                    <button
                      key={brand}
                      type="button"
                      className={`vb-tab ${activeTab === brand ? "active" : ""}`}
                      aria-pressed={activeTab === brand}
                      onClick={() => {
                        setActiveTab(brand);
                        setPage(0);
                      }}
                    >
                      {brand}
                    </button>
                  ))}
                </div>
                {canScrollRight && (
                  <button
                    type="button"
                    className="vb-tab-scroll vb-tab-scroll-right"
                    aria-label="Scroll brands right"
                    onClick={() =>
                      tabsRef.current?.scrollBy({
                        left: 240,
                        behavior: "smooth",
                      })
                    }
                  >
                    <ChevronRight size={16} />
                  </button>
                )}
              </div>
              <div className="vb-results-heading">
                <div>
                  <span className="vb-section-label">THE COLLECTION</span>
                  <h3>
                    {familyFilter
                      ? familyFilters.find((f) => f.key === familyFilter)?.label
                      : "An EV for every direction."}
                  </h3>
                </div>
                <div className="vb-results-meta">
                  <span role="status" aria-live="polite">
                    {filtered.length}{" "}
                    {filtered.length === 1 ? "vehicle" : "vehicles"}
                  </span>
                  {hasFilters && (
                    <button type="button" onClick={reset}>
                      Reset filters <X size={12} />
                    </button>
                  )}
                </div>
              </div>
              {visible.length ? (
                <div className="vb-grid">
                  {visible.map((entry) => {
                    const isSelected = selectedVehicleId === entry.id;
                    const source = vehiclePhotoFor(entry.id);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className={`vb-card ${isSelected ? "selected" : ""}`}
                        aria-label={entry.name}
                        aria-pressed={isSelected}
                        onClick={() => {
                          setSelectedVehicleId(entry.id);
                          if (categories.some((c) => c.id === entry.category))
                            onSelectCategory(entry.category);
                          onSelectVehicle(entry);
                        }}
                      >
                        <div className="vb-card-top">
                          <span>{entry.manufacturer}</span>
                          <span className="vb-select-indicator">
                            {isSelected ? (
                              <Check size={14} />
                            ) : (
                              <Plus size={14} />
                            )}
                          </span>
                        </div>
                        <div className="vb-card-image">
                          {entry.imageUrl && !imgErrors[entry.id] ? (
                            <img
                              src={entry.imageUrl}
                              alt={entry.name}
                              loading="lazy"
                              decoding="async"
                              width={source?.width ?? 640}
                              height={source?.height ?? 400}
                              onError={() =>
                                setImgErrors((prev) => ({
                                  ...prev,
                                  [entry.id]: true,
                                }))
                              }
                            />
                          ) : (
                            <span className="vb-photo-unavailable">
                              <CameraOff size={25} />
                              <span>
                                {entry.id === "two-wheeler-generic"
                                  ? "Your own vehicle"
                                  : "Photo unavailable"}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="vb-card-info">
                          <span className="vb-card-name">{entry.name}</span>
                          <span className="vb-card-category">
                            <VehicleIcon category={entry.category} size={14} />
                            <span className="vb-card-kind">
                              {entry.category.replaceAll("_", " ")}
                            </span>
                            <span className="vb-card-action">
                              {isSelected ? "Selected" : "Select"}
                              <ArrowUpRight size={13} />
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="vb-empty">
                  <Search size={30} />
                  <h3>No match just yet.</h3>
                  <p>
                    Try another model, brand or vehicle type. You can also enter
                    your own EV.
                  </p>
                  <button type="button" onClick={reset}>
                    Show all vehicles <ArrowUpRight size={15} />
                  </button>
                </div>
              )}
              <div className="vb-footer">
                <span className="vb-count">
                  {filtered.length
                    ? `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, filtered.length)} of ${filtered.length} vehicles`
                    : "0 vehicles"}
                </span>
                <nav
                  className="vb-pagination"
                  aria-label="Vehicle collection pages"
                >
                  <button
                    type="button"
                    aria-label="Previous vehicles"
                    disabled={currentPage === 0}
                    onClick={() => changePage(currentPage - 1)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span>
                    Page {currentPage + 1} of {pages}
                  </span>
                  <button
                    type="button"
                    aria-label="Next vehicles"
                    disabled={currentPage + 1 >= pages}
                    onClick={() => changePage(currentPage + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </nav>
              </div>
            </>
          )}
          {custom && (
            <div className="vb-custom-category">
              <span className="vb-eyebrow">MAKE ROOM FOR YOUR EV</span>
              <h3>Every electric has a place.</h3>
              <p>
                Choose your vehicle type. You can add your model and
                specifications in the next step.
              </p>
              <label htmlFor={customCategoryId}>
                Vehicle type
                <select
                  id={customCategoryId}
                  aria-label="Vehicle type"
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedVehicleId("");
                    onSelectCategory(e.target.value);
                  }}
                >
                  <option value="">Choose your EV type</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      </div>
      <div className="vb-selection" aria-label="Vehicle selection">
        <div className="vb-selection-copy">
          <span className="vb-selection-icon">
            {selected && !custom ? (
              <VehicleImage referenceId={selected.id} size="small" decorative />
            ) : (
              <CarFront size={23} />
            )}
          </span>
          <div>
            <small>
              {custom
                ? "YOUR OWN ELECTRIC"
                : selected
                  ? "LOOKS LIKE YOUR ELECTRIC"
                  : "YOUR NEXT STEP"}
            </small>
            <strong>
              {custom
                ? (categories.find((c) => c.id === selectedCategory)?.label ??
                  "Choose a vehicle type")
                : (selected?.name ?? "Find your EV to get started")}
            </strong>
          </div>
        </div>
        <button
          type="button"
          className="vb-continue"
          disabled={!selectedCategory || (!custom && !selected)}
          onClick={onContinue}
        >
          Continue <ArrowUpRight size={18} />
        </button>
      </div>
      {!custom && (
        <details className="vb-photo-sources">
          <summary>About these vehicle images</summary>
          <p>
            Images are model references. Year, trim and original paint colour
            may vary. Your charging details are reviewed separately.
          </p>
          <ul>
            {visible
              .filter((v) => vehiclePhotoFor(v.id))
              .map((v) => (
                <li key={v.id}>
                  <a
                    href={vehiclePhotoFor(v.id)!.sourcePage}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {v.name} · {vehiclePhotoFor(v.id)!.credit}
                  </a>
                </li>
              ))}
          </ul>
        </details>
      )}
    </div>
  );
}
