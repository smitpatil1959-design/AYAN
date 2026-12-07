import {
  BatteryCharging,
  CarFront,
  Fingerprint,
  PlugZap,
  Route,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { WorkspaceView } from "../../lib/workspaceAppearance";

const symbols = {
  overview: BatteryCharging,
  garage: CarFront,
  chargers: PlugZap,
  compare: SlidersHorizontal,
  journeys: Route,
  readiness: ShieldCheck,
  settings: Fingerprint,
};

/** Decorative energy artwork only; it never represents live station or trip data. */
export function WorkspacePageArt({ view }: { view: WorkspaceView }) {
  const Symbol = symbols[view];
  return (
    <div className={`ws3-page-art ws3-page-art--${view}`} aria-hidden="true">
      <svg className="ws3-art-orbit" viewBox="0 0 240 240" fill="none">
        <circle
          cx="120"
          cy="120"
          r="111"
          stroke="currentColor"
          strokeOpacity=".18"
        />
        <circle
          cx="120"
          cy="120"
          r="92"
          stroke="currentColor"
          strokeOpacity=".25"
          strokeDasharray="2 10"
        />
        <path
          d="M120 9a111 111 0 0 1 111 111"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="120" cy="9" r="6" fill="currentColor" />
        <circle cx="120" cy="231" r="4" fill="currentColor" />
        <path
          d="M14 120h23m166 0h23M120 34v12m0 148v12"
          stroke="currentColor"
          strokeOpacity=".3"
        />
      </svg>
      <div className="ws3-art-symbol">
        <Symbol size={82} strokeWidth={1.15} />
      </div>
      <span className="ws3-art-spark ws3-art-spark--one" />
      <span className="ws3-art-spark ws3-art-spark--two" />
    </div>
  );
}

export function WorkspaceBackdrop() {
  return (
    <div className="ws3-backdrop" aria-hidden="true">
      <span className="ws3-ambient ws3-ambient--one" />
      <span className="ws3-ambient ws3-ambient--two" />
      <span className="ws3-backdrop-grid" />
    </div>
  );
}
