import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ArrowRight,
  CarFront,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  ChevronDown,
  BatteryCharging,
  Gauge,
  PlugZap,
  Plus,
  Route,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Bookmark,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import { authClient } from "../lib/supabase";
import type { Profile } from "../../shared/contracts";
import { ActiveVehicleSelector } from "../features/garage/Garage";
import { useActiveVehicle, useGarage } from "../features/garage/data";
import { VehicleImage } from "../components/VehicleImage";
import { PageIntro } from "../components/workspace/PageIntro";
import { ConnectionStatus } from "../components/workspace/ConnectionStatus";
import { WorkspaceBackdrop } from "../components/workspace/WorkspaceArtwork";
import { workspaceView } from "../lib/workspaceAppearance";
import "../workspace-redesign.css";
import "../workspace-atmosphere.css";
import "../components/workspace/WorkspacePolish.css";

const navigation = [
  {
    path: "/app",
    label: "Overview",
    mobile: "Home",
    description: "Your EV and recent plans",
    icon: LayoutDashboard,
  },
  {
    path: "/app/garage",
    label: "My Garage",
    mobile: "Garage",
    description: "Your vehicles and specifications",
    icon: CarFront,
  },
  {
    path: "/app/chargers",
    label: "Find chargers",
    mobile: "Charge",
    description: "Search places to charge",
    icon: PlugZap,
  },
  {
    path: "/app/compare",
    label: "Compare costs",
    mobile: "Compare",
    description: "Compare charging estimates",
    icon: SlidersHorizontal,
  },
  {
    path: "/app/journeys",
    label: "Plan a trip",
    mobile: "Trips",
    description: "Routes and charging stops",
    icon: Route,
  },
  {
    path: "/app/journeyproof",
    label: "Trip readiness",
    mobile: "Readiness",
    description: "Review your saved journey evidence",
    icon: ShieldCheck,
  },
];

export function Workspace() {
  const navigate = useNavigate(),
    location = useLocation(),
    { session } = useAuth(),
    active = useActiveVehicle();
  const [menuOpen, setMenuOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const accountPanel = useRef<HTMLElement>(null),
    menuButton = useRef<HTMLButtonElement>(null);
  const current =
    navigation.find(
      (n) => n.path !== "/app" && location.pathname.startsWith(n.path),
    ) ?? navigation[0];
  const currentLabel = location.pathname.startsWith("/app/settings")
    ? "Settings"
    : current.label;
  const accountName = session?.user.email?.split("@")[0] || "My account";
  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    accountPanel.current?.querySelector<HTMLElement>("button,a")?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        menuButton.current?.focus();
      }
      if (event.key !== "Tab") return;
      const controls = accountPanel.current?.querySelectorAll<HTMLElement>(
        "a[href],button:not([disabled])",
      );
      if (!controls?.length) return;
      const first = controls[0],
        last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keydown);
    };
  }, [menuOpen]);
  async function logout() {
    setBusy(true);
    setError("");
    try {
      const result = await authClient().auth.signOut();
      if (result.error) throw result.error;
      navigate("/auth/sign-in", { replace: true });
    } catch {
      setError("Could not sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="workspace ws-redesign"
      data-workspace-view={workspaceView(location.pathname)}
    >
      <WorkspaceBackdrop />
      <a className="ws-skip-link" href="#workspace-page">
        Skip to page content
      </a>
      <header className="ws2-header">
        <div className="ws2-topbar">
          <Link
            to="/app"
            className="ws2-brand"
            aria-label="AYAN workspace home"
          >
            AYAN
            <span>
              <ArrowUpRight size={19} aria-hidden="true" />
            </span>
          </Link>
          <nav className="ws2-navigation" aria-label="Driver workspace">
            {navigation.map(
              ({ path, label, mobile, description, icon: Icon }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === "/app"}
                  aria-label={`${label} (${mobile})`}
                  title={description}
                >
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  <span className="ws2-desktop-label">{label}</span>
                  <span className="ws2-mobile-label">{mobile}</span>
                </NavLink>
              ),
            )}
          </nav>
          <div className="ws2-account-actions">
            <Link
              className="ws2-settings-link"
              to="/app/settings"
              aria-label="Account Settings"
            >
              <Settings size={18} aria-hidden="true" />
              <span>Settings</span>
            </Link>
            <button
              className="ws2-account-button"
              ref={menuButton}
              aria-label="Open account menu"
              aria-haspopup="dialog"
              aria-controls="workspace-account"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <span className="ws2-avatar">
                {accountName.slice(0, 2).toUpperCase()}
              </span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="ws2-contextbar">
          <div className="ws2-page-location">
            <span>My workspace</span>
            <ChevronRight size={13} aria-hidden="true" />
            <strong>{currentLabel}</strong>
          </div>
          <div className="ws2-vehicle-switcher">
            {active.vehicle ? (
              <ActiveVehicleSelector />
            ) : active.isPending ? (
              <span>Loading your EV...</span>
            ) : active.error ? (
              <Link to="/app/garage">
                <CarFront size={17} aria-hidden="true" /> Open Garage
              </Link>
            ) : (
              <Link to="/app/garage/new">
                <CarFront size={17} aria-hidden="true" /> Add your EV{" "}
                <Plus size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
          <Link to="/" className="ws2-public-link">
            Visit AYAN <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </header>
      <main className="workspace-main">
        <div id="workspace-page" className="ws-page-content" tabIndex={-1}>
          <ConnectionStatus />
          <Outlet />
        </div>
      </main>
      {menuOpen && (
        <div className="ws2-account-layer">
          <button
            className="ws2-account-backdrop"
            aria-label="Dismiss account menu"
            onClick={() => {
              setMenuOpen(false);
              menuButton.current?.focus();
            }}
          />
          <aside
            className="ws2-account-panel"
            id="workspace-account"
            ref={accountPanel}
            role="dialog"
            aria-modal="true"
            aria-label="Your AYAN account"
            onClick={(event) => {
              if ((event.target as Element).closest("a")) setMenuOpen(false);
            }}
          >
            <header>
              <span className="ws-kicker">YOUR ACCOUNT</span>
              <button
                className="ws2-icon-button"
                aria-label="Close account menu"
                onClick={() => {
                  setMenuOpen(false);
                  menuButton.current?.focus();
                }}
              >
                <X size={20} />
              </button>
            </header>
            <span className="ws2-account-avatar">
              {accountName.slice(0, 2).toUpperCase()}
            </span>
            <h2>{accountName}</h2>
            <p>{session?.user.email}</p>
            <Link to="/app/settings">
              <Settings size={18} /> Account Settings <ArrowUpRight size={16} />
            </Link>
            <Link to="/app/garage">
              <CarFront size={18} /> My EV Garage <ArrowUpRight size={16} />
            </Link>
            <Link to="/">
              <ArrowUpRight size={18} /> Visit AYAN
            </Link>
            <div className="ws2-account-vehicle">
              <VehicleImage vehicle={active.vehicle} decorative />
              <span>
                {active.vehicle?.nickname ||
                  active.vehicle?.model ||
                  "No EV selected"}
                <small>Your selected electric vehicle</small>
              </span>
            </div>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="ws2-signout" disabled={busy} onClick={logout}>
              <LogOut size={17} />
              {busy ? "Signing out..." : "Sign out"}
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}

export function Dashboard() {
  const { session } = useAuth(),
    active = useActiveVehicle(),
    garage = useGarage(),
    navigate = useNavigate(),
    [search, setSearch] = useState("");
  const profile = useQuery({
    queryKey: ["profile", session?.user.id],
    queryFn: () => api<Profile>("/profile"),
  });
  const journeys = useQuery({
    queryKey: ["journeys", session?.user.id, 0],
    queryFn: () =>
      api<{
        journeys: { id: string; name: string; updated_at: string }[];
        next_offset: number | null;
      }>("/saferoute/journeys?offset=0"),
    retry: false,
    staleTime: 30000,
  });
  const firstName = profile.data?.full_name?.trim().split(/\s+/)[0],
    v = active.vehicle;
  const capacity =
      v?.specs.battery_usable_kwh ??
      (!v?.applicability_warning ? v?.catalog?.specs.battery_usable_kwh : null),
    range =
      v?.specs.range_km ??
      (!v?.applicability_warning ? v?.catalog?.specs.range_km : null);
  return (
    <section className="workspace-content ws-dashboard">
      <PageIntro
        eyebrow="YOUR ELECTRIC, EVERY DAY"
        title={
          firstName
            ? `Good to see you, ${firstName}.`
            : "Welcome to your electric everyday."
        }
        description="Your EV, a place to charge, and a clear plan for the road ahead."
        actions={
          <Link to="/app/journeys" className="button button-outline">
            <Plus size={16} />
            Plan a journey
          </Link>
        }
      />
      <div className="ws2-dashboard-hero">
        <article className="ws2-my-electric">
          <header className="ws2-card-top">
            <span className="ws-kicker">
              <CarFront size={14} /> YOUR ELECTRIC
            </span>
            <Link to="/app/garage">
              My Garage <ArrowUpRight size={15} />
            </Link>
          </header>
          {active.isPending ? (
            <div className="ws-skeleton" role="status">
              Loading your EV...
            </div>
          ) : active.error ? (
            <div className="ws2-empty-vehicle">
              <CarFront size={42} />
              <h2>Your Garage couldn't load.</h2>
              <Link to="/app/garage">
                Open Garage <ArrowRight size={15} />
              </Link>
            </div>
          ) : v ? (
            <>
              <div className="ws2-vehicle-heading">
                <div>
                  <h2>{v.nickname || `${v.manufacturer} ${v.model}`}</h2>
                  <p>
                    {v.manufacturer} / {v.category_id.replaceAll("_", " ")}
                  </p>
                </div>
                <span className="ws2-selected-badge">Selected EV</span>
              </div>
              <div className="ws2-vehicle-stage">
                <VehicleImage vehicle={v} size="detail" />
              </div>
              <div className="ws2-vehicle-facts">
                <div>
                  <BatteryCharging size={18} />
                  <span>
                    Usable battery
                    <strong>
                      {capacity != null ? `${capacity} kWh` : "Not provided"}
                    </strong>
                  </span>
                </div>
                <div>
                  <Gauge size={18} />
                  <span>
                    Published / supplied range
                    <strong>
                      {range != null ? `${range} km` : "Not provided"}
                    </strong>
                  </span>
                </div>
                <Link
                  to={`/app/garage/${v.id}`}
                  aria-label="View vehicle details"
                >
                  <ArrowUpRight size={23} />
                </Link>
              </div>
            </>
          ) : (
            <div className="ws2-empty-vehicle">
              <CarFront size={52} strokeWidth={1.1} />
              <h2>Your EV belongs here.</h2>
              <p>
                Add it once to personalise charging checks and trip estimates.
              </p>
              <Link to="/app/garage/new" className="button button-yellow">
                <Plus size={16} /> Add your first EV
              </Link>
            </div>
          )}
        </article>
        <article className="ws2-charge-search">
          <div className="ws2-charge-heading">
            <span className="ws-kicker">FIND YOUR NEXT CHARGE</span>
            <span>
              <PlugZap size={36} strokeWidth={1.4} />
            </span>
          </div>
          <h2>
            A place to charge.
            <br />
            <span>A reason to go.</span>
          </h2>
          <p>
            Search a city or area. Check the equipment and decide what fits your
            EV.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              navigate(
                `/app/chargers${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ""}`,
              );
            }}
          >
            <label htmlFor="dashboard-city">
              Where would you like to charge?
            </label>
            <div className="ws2-search-field">
              <Search size={18} aria-hidden="true" />
              <input
                id="dashboard-city"
                type="search"
                maxLength={80}
                placeholder="City, area or address"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button
                type="submit"
                className="button button-yellow"
                aria-label="Find chargers from dashboard"
                title="Find chargers"
              >
                <ArrowRight size={21} aria-hidden="true" />
              </button>
            </div>
          </form>
          <Link to="/app/chargers" className="ws2-search-link">
            Explore all charging locations <ArrowRight size={15} />
          </Link>
        </article>
      </div>
      <div className="ws2-section-title">
        <h2>Your next move</h2>
        <span>Everything you need for the road ahead.</span>
      </div>
      <div className="ws2-task-grid">
        {[
          {
            to: "/app/compare",
            icon: SlidersHorizontal,
            title: "Compare charging costs",
            text: "Same EV, clear price breakdowns.",
            label: "TrueCost 360",
          },
          {
            to: "/app/journeys",
            icon: Route,
            title: "Plan a trip",
            text: "Road routes, charge stops and backups.",
            label: "SafeRoute",
          },
          {
            to: "/app/journeyproof",
            icon: ShieldCheck,
            title: "Check trip readiness",
            text: "Your plan and its evidence, together.",
            label: "JourneyProof",
          },
        ].map(({ to, icon: Icon, title, text, label }) => (
          <Link key={to} to={to} className="ws2-task-card">
            <span className="ws2-task-icon">
              <Icon size={22} strokeWidth={1.7} />
            </span>
            <div>
              <small>{label}</small>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
            <ArrowUpRight size={18} />
          </Link>
        ))}
      </div>
      <div className="ws-dashboard-bottom">
        <article className="ws-panel ws-recent">
          <div className="ws-card-heading">
            <div>
              <span className="ws-kicker">
                <Bookmark size={14} />
                PICK UP WHERE YOU LEFT OFF
              </span>
              <h2>Your saved journeys</h2>
            </div>
            <Link to="/app/journeys" className="ws-subtle-link">
              View all <ArrowUpRight size={15} />
            </Link>
          </div>
          {journeys.isPending ? (
            <div className="ws-skeleton" role="status">
              Loading saved journeys…
            </div>
          ) : journeys.error ? (
            <div className="ws-history-empty">
              <Route size={28} />
              <div>
                <strong>Saved journeys couldn't load.</strong>
                <p>Your other workspace tools are still available.</p>
                <button
                  className="ws-subtle-link"
                  onClick={() => journeys.refetch()}
                >
                  Try again
                </button>
              </div>
            </div>
          ) : journeys.data?.journeys?.length ? (
            <div className="ws-recent-list">
              {journeys.data.journeys.slice(0, 3).map((j) => (
                <Link key={j.id} to={`/app/journeys?journey=${j.id}`}>
                  <span className="ws-recent-icon">
                    <Route size={19} />
                  </span>
                  <div>
                    <strong>{j.name}</strong>
                    <small>
                      Updated{" "}
                      {new Date(j.updated_at).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}{" "}
                      · Recheck before travelling
                    </small>
                  </div>
                  <ArrowUpRight size={18} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="ws-history-empty">
              <span className="ws-recent-icon">
                <Route size={28} />
              </span>
              <div>
                <strong>Your next journey starts here.</strong>
                <p>
                  Save a plan to come back to its route and charging
                  assumptions.
                </p>
                <Link to="/app/journeys" className="ws-subtle-link">
                  Create your first journey <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          )}
        </article>
        <article className="ws-panel ws-next-step">
          <span className="ws-kicker">
            <Sparkles size={14} />A GOOD PLACE TO START
          </span>
          <h2>
            {!v
              ? "Make AYAN fit your EV."
              : capacity == null
                ? "A few details go a long way."
                : "Your EV goes with you."}
          </h2>
          <p>
            {!v
              ? "Add your EV to personalise equipment checks and charging estimates."
              : capacity == null
                ? "Add usable battery capacity to your vehicle details for more useful charging and battery estimates."
                : "The selected EV is shared across charger search, price comparison and journey planning. Change it anytime from the top bar."}
          </p>
          <Link
            to={v ? `/app/garage/${v.id}` : "/app/garage/new"}
            className="ws-subtle-link"
          >
            {v ? "Review vehicle details" : "Set up your Garage"}
            <ArrowUpRight size={17} />
          </Link>
          <div className="ws-private-note">
            <ShieldCheck size={15} />
            Your Garage and saved plans are private.
          </div>
          <Link className="ws-subtle-link" to="/app/journeyproof">
            Open JourneyProof <ArrowUpRight size={16} />
          </Link>
        </article>
      </div>
      <footer className="ws-dashboard-foot">
        <span>AYAN · Every journey, simplified.</span>
        <span>
          {garage.data
            ? `${garage.data.vehicles.length}${garage.hasNextPage ? "+" : ""} ${garage.data.vehicles.length === 1 ? "vehicle" : "vehicles"} in your Garage`
            : "Your personal driver workspace"}
        </span>
      </footer>
    </section>
  );
}
