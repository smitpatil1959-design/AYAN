import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowUpRight,
  BatteryCharging,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileCheck2,
  Layers3,
  LockKeyhole,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  ShieldCheck,
} from "lucide-react";
import { VehicleImage } from "../../components/VehicleImage";
import type { GarageVehicle } from "../../../shared/ev/contracts";
import { isProofStale, proofLabels } from "../../../shared/journeyproof";
import type {
  ProofList,
  ProofSummary,
  ReceivedProof,
} from "../../../shared/journeyproof";
import "./readinessStudio.css";

export type SavedReadinessItem = ProofList["proofs"][number];
export type ReadinessSetupProps = {
  vehicle: GarageVehicle | null;
  hasSummary: boolean;
  busy: string;
  form: {
    journey: string;
    linkedJourney: string | null;
    name: string;
    strategy: "time" | "distance";
    onJourney(value: string): void;
    onName(value: string): void;
    onStrategy(value: "time" | "distance"): void;
    onGenerate(): void;
  };
  journeys: {
    items: { id: string; name: string }[];
    loading: boolean;
    error?: string;
    onRetry(): void;
  };
  library: {
    items: SavedReadinessItem[];
    loading: boolean;
    error?: string;
    selectedId: string | null;
    offset: number;
    nextOffset: number | null;
    onOpen(item: SavedReadinessItem): void;
    onPage(offset: number): void;
    onRetry(): void;
  };
};
export const readinessTime = (value: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString()
    : "Undated";

export function EvidenceGuide() {
  return (
    <div
      className="jps-evidence-guide"
      aria-label="What your readiness summary reviews"
    >
      <div className="jps-guide-intro">
        <span className="jps-mini-icon">
          <Layers3 size={19} />
        </span>
        <span>
          ONE JOURNEY.<strong>The whole picture.</strong>
        </span>
      </div>
      {[
        {
          icon: BatteryCharging,
          title: "Battery outlook",
          copy: "Start, arrival & reserve",
        },
        {
          icon: ShieldCheck,
          title: "Charging evidence",
          copy: "Equipment, access & prices",
        },
        {
          icon: Route,
          title: "A second option",
          copy: "Backups, where feasible",
        },
      ].map(({ icon: Icon, title, copy }) => (
        <div className="jps-guide-item" key={title}>
          <Icon size={19} />
          <span>
            <strong>{title}</strong>
            <small>{copy}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

export function ReadinessSetup({
  vehicle,
  hasSummary,
  busy,
  form,
  journeys,
  library,
}: ReadinessSetupProps) {
  const emptyJourneys =
    !journeys.loading &&
    !journeys.error &&
    !journeys.items.length &&
    !form.linkedJourney;
  return (
    <details className="jp-management jps-management" open={!hasSummary}>
      <summary>
        <span>
          <span className="jps-mini-icon">
            <FileCheck2 size={18} />
          </span>
          <span>
            <strong>Saved summaries & new checks</strong>
            <small>Your journey review desk</small>
          </span>
        </span>
        <span className="jps-management-toggle">
          <span>{hasSummary ? "Choose a journey" : "START HERE"}</span>
          <ChevronDown size={18} />
        </span>
      </summary>
      <div className="jp-setup jps-setup">
        <form
          className="jp-panel jp-generator jps-generator"
          onSubmit={(e) => {
            e.preventDefault();
            form.onGenerate();
          }}
        >
          <div className="jps-generator-heading">
            <div>
              <span className="ws-kicker">A LITTLE CLARITY BEFORE YOU GO</span>
              <h2>Make your JourneyProof.</h2>
              <p>
                Bring your saved route, battery outlook and charging evidence
                into one review.
              </p>
            </div>
            <span className="jps-heading-icon">
              <ShieldCheck size={29} strokeWidth={1.4} />
            </span>
          </div>
          <div className="jps-vehicle-context">
            <VehicleImage vehicle={vehicle} decorative />
            <div>
              <small>CURRENT GARAGE SELECTION</small>
              <strong>
                {vehicle?.nickname ||
                  (vehicle
                    ? `${vehicle.manufacturer} ${vehicle.model}`
                    : "No active EV selected")}
              </strong>
              <p>This check uses the EV saved with your journey.</p>
            </div>
            <Link to="/app/garage" aria-label="Review your EV Garage">
              <ArrowUpRight size={18} />
            </Link>
          </div>
          <div className="jps-form-step">
            <span className="jps-step-number">01</span>
            <div className="jps-step-content">
              <label>
                Saved journey
                <select
                  value={form.journey}
                  onChange={(e) => form.onJourney(e.target.value)}
                  required
                  aria-describedby="jps-journey-hint"
                >
                  <option value="">
                    {journeys.loading
                      ? "Loading your saved journeys…"
                      : "Choose a saved plan"}
                  </option>
                  {form.linkedJourney &&
                    !journeys.items.some(
                      (j) => j.id === form.linkedJourney,
                    ) && (
                      <option value={form.linkedJourney}>
                        Journey opened from SafeRoute
                      </option>
                    )}
                  {journeys.items.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.name}
                    </option>
                  ))}
                </select>
              </label>
              <p id="jps-journey-hint" className="jps-field-hint">
                Choose a saved plan to check again with current records.
              </p>
            </div>
          </div>
          <div className="jps-form-step">
            <span className="jps-step-number">02</span>
            <div className="jps-step-content jp-form-row">
              <label>
                Summary name
                <input
                  maxLength={100}
                  value={form.name}
                  onChange={(e) => form.onName(e.target.value)}
                  required
                />
              </label>
              <label>
                Route preference
                <select
                  value={form.strategy}
                  onChange={(e) =>
                    form.onStrategy(e.target.value as "time" | "distance")
                  }
                >
                  <option value="time">Estimated time</option>
                  <option value="distance">Road distance</option>
                </select>
              </label>
            </div>
          </div>
          {journeys.error && (
            <div role="alert" className="jps-inline-message">
              <p>{journeys.error}</p>
              <button
                type="button"
                className="jps-text-button"
                onClick={journeys.onRetry}
              >
                Try loading journeys again <RefreshCw size={13} />
              </button>
            </div>
          )}
          {emptyJourneys && (
            <div className="jps-inline-message jps-first-journey">
              <MapPin size={20} />
              <div>
                <strong>Your first check starts with a journey.</strong>
                <p>
                  Plan a route and save it, then return here to review its
                  readiness.
                </p>
                <Link to="/app/journeys">
                  Plan and save a journey <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
          )}
          <div className="jps-generate-footer">
            <button
              className="button button-yellow"
              disabled={!!busy || !form.journey || !form.name.trim()}
              aria-busy={busy === "Generating"}
            >
              {busy === "Generating" ? (
                <RefreshCw size={17} className="jps-spin" />
              ) : (
                <ShieldCheck size={17} />
              )}
              <span>
                {busy === "Generating"
                  ? "Checking roads & evidence."
                  : "Generate & save summary"}
              </span>
              <ArrowUpRight size={17} />
            </button>
            <span>
              <LockKeyhole size={13} />
              Saved privately to your account
            </span>
          </div>
          <p className="jps-generation-note">
            A dated snapshot of the available evidence. Review the result and
            recheck before travel.
          </p>
        </form>

        <aside className="jp-panel jp-saved jps-library">
          <div className="jps-library-heading">
            <span className="jps-mini-icon">
              <Bookmark size={19} />
            </span>
            <span className="ws-kicker">YOUR SAVED JOURNEYPROOFS</span>
            {!library.loading && !library.error && (
              <span
                className="jps-library-count"
                aria-label="Summaries on this page"
              >
                {library.items.length}
              </span>
            )}
          </div>
          <h2>
            Good plans.
            <br />
            <span>Kept close.</span>
          </h2>
          <p className="jps-library-copy">
            Pick up a saved summary, or make a fresh check when plans change.
          </p>
          {library.loading ? (
            <div className="jps-library-state" role="status">
              <RefreshCw className="jps-spin" size={24} />
              <strong>Loading saved summaries.</strong>
            </div>
          ) : library.error ? (
            <div className="jps-library-state" role="alert">
              <FileCheck2 size={26} />
              <strong>We couldn’t open your summaries.</strong>
              <p>{library.error}</p>
              <button
                type="button"
                className="button button-outline"
                onClick={library.onRetry}
              >
                Try again
              </button>
            </div>
          ) : library.items.length ? (
            <ul className="jps-library-list">
              {library.items.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={item.id === library.selectedId ? "selected" : ""}
                    aria-current={
                      item.id === library.selectedId ? "true" : undefined
                    }
                    disabled={!!busy}
                    onClick={() => library.onOpen(item)}
                  >
                    <span className="jps-library-index">
                      {String(library.offset + index + 1).padStart(2, "0")}
                    </span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.calculation_verified_at === null
                          ? "Generate a fresh summary"
                          : readinessTime(item.created_at)}
                      </small>
                      {item.id === library.selectedId && (
                        <span className="jps-open-label">
                          <Check size={11} />
                          Viewing this summary
                        </span>
                      )}
                    </span>
                    <ArrowUpRight size={17} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="jps-library-state jps-library-empty">
              <div className="jps-empty-art" aria-hidden="true">
                <span />
                <span />
                <div>
                  <FileCheck2 size={34} strokeWidth={1.2} />
                  <i>
                    <Plus size={13} />
                  </i>
                </div>
              </div>
              <strong>
                A little preparation.
                <br />A clearer way forward.
              </strong>
              <p>
                Your saved summaries will appear here after your first readiness
                check.
              </p>
              <span className="jps-empty-direction">
                <ArrowDown size={14} />
                Start with a saved journey
              </span>
            </div>
          )}
          {(library.offset > 0 || library.nextOffset !== null) && (
            <div className="jp-pagination">
              <button
                type="button"
                disabled={!!busy || !library.offset}
                onClick={() => library.onPage(Math.max(0, library.offset - 20))}
              >
                <ChevronLeft size={15} />
                Previous summaries
              </button>
              <button
                type="button"
                disabled={!!busy || library.nextOffset === null}
                onClick={() => library.onPage(library.nextOffset!)}
              >
                More summaries
                <ChevronRight size={15} />
              </button>
            </div>
          )}
          <div className="jps-library-private">
            <LockKeyhole size={15} />
            <p>
              Your route details stay private.
              <br />
              <span>You choose what to share, and with whom.</span>
            </p>
          </div>
        </aside>
      </div>
    </details>
  );
}

export function Readiness({
  summary,
  now,
}: {
  summary: ProofSummary | ReceivedProof;
  now: number;
}) {
  const stale = isProofStale(summary.generated_at, now);
  return (
    <div
      className={`jp-readiness ${summary.status === "NOT_FEASIBLE" ? "jp-blocked" : ""}`}
      data-readiness={summary.status}
      data-stale={stale}
    >
      <span className="jp-readiness-icon">
        <ShieldCheck size={29} />
      </span>
      <div className="jps-readiness-copy">
        <span className="ws-kicker">JOURNEY READINESS</span>
        <h2>
          {stale
            ? "Recheck before you go"
            : (proofLabels[summary.status] ?? "Needs verification")}
        </h2>
        <p>
          {stale
            ? "This saved snapshot is older than 15 minutes or has an invalid timestamp. Generate a new summary before relying on it."
            : "A clear view of the evidence. Every estimate still needs your review before travel."}
        </p>
        <small>
          <Clock3 size={13} />
          Generated {readinessTime(summary.generated_at)} · Snapshot, not live
          monitoring
        </small>
      </div>
      <span className="jp-private">
        <LockKeyhole size={13} />
        Private by default
      </span>
    </div>
  );
}

export function Battery({ value }: { value: ProofSummary["battery"] }) {
  const pct = (n: number | null) =>
    n === null ? "Unknown" : `${n.toFixed(1)}%`;
  return (
    <section className="jp-panel jp-battery">
      <div className="jps-battery-heading">
        <div className="jp-panel-title">
          <span className="jps-mini-icon">
            <BatteryCharging size={20} />
          </span>
          <div>
            <span className="ws-kicker">ENERGY / YOUR BATTERY OUTLOOK</span>
            <h2>Your battery, through the journey</h2>
          </div>
        </div>
        <span className="jps-model-label">Modelled estimate</span>
      </div>
      <div className="jp-battery-track" aria-hidden="true">
        <div
          style={{ width: `${Math.min(100, Math.max(0, value.current_pct))}%` }}
        />
        <span style={{ left: `${value.reserve_pct}%` }} />
      </div>
      <div className="jps-battery-legend">
        <span>
          <i />
          Starting charge
        </span>
        <span>
          <i />
          Reserve target
        </span>
      </div>
      <div className="jp-battery-values">
        {[
          { label: "Starting charge", value: `${value.current_pct}%` },
          { label: "Predicted arrival", value: pct(value.arrival_pct) },
          { label: "Minimum on route", value: pct(value.minimum_pct) },
          { label: "Reserve target", value: `${value.reserve_pct}%` },
        ].map((v) => (
          <div key={v.label}>
            <small>{v.label}</small>
            <strong>{v.value}</strong>
          </div>
        ))}
      </div>
      <p className="jp-muted">
        Consumption, weather, payload and charging conditions can change the
        outcome.
      </p>
    </section>
  );
}
