import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import {
  networkCoverageSchema,
  currentNetworkAvailability,
} from "../../../shared/network-coverage";
import { readStations, sourceDate } from "./data";
import "./networkCoverage.css";

export default function NetworkCoverage({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    dialog.showModal();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      dialog.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  const query = useQuery({
    queryKey: ["network-coverage"],
    queryFn: async ({ signal }) =>
      networkCoverageSchema.parse(
        await readStations<unknown>("/stations/coverage", false, { signal }),
      ),
    staleTime: 30000,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const data = query.data;
  const live = data ? currentNetworkAvailability(data, now) : null;
  const number = (value: number) => value.toLocaleString("en-IN");
  return (
    <dialog
      ref={ref}
      className="nc-dialog"
      aria-labelledby="nc-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.target === e.currentTarget &&
          (e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom)
        )
          onClose();
      }}
    >
      <header>
        <div>
          <span className="nc-eyebrow">AYAN NETWORK</span>
          <h2 id="nc-title">Data coverage</h2>
        </div>
        <button
          type="button"
          aria-label="Close data coverage"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>
      <p>See which locations and live readings AYAN can currently show.</p>
      {query.isPending && <p role="status">Checking connected sources…</p>}
      {query.isError && (
        <p role="alert">
          Coverage could not be checked. Saved counts may be out of date.
        </p>
      )}
      {data && (
        <>
          <dl className="nc-counts">
            <div>
              <dt>Imported location records</dt>
              <dd>{number(data.imported_location_records)}</dd>
            </div>
            <div>
              <dt>Direct operator locations · VDYUT</dt>
              <dd>{number(data.direct_operator_location_records)}</dd>
            </div>
            <div>
              <dt>Recent connector readings · VDYUT</dt>
              <dd>{number(live?.reporting_connectors ?? 0)}</dd>
            </div>
            <div>
              <dt>Connectors reporting available · VDYUT</dt>
              <dd>{live ? number(live.available_connectors) : "Unknown"}</dd>
            </div>
          </dl>
          <p className="nc-explanation">
            Locations are source records; the same physical site may appear in
            multiple sources. A connector is a charging outlet. Directory
            entries do not confirm that a charger is working or available.
          </p>
          <p role="status" className="nc-live-note">
            {live
              ? `Operator snapshot: ${sourceDate(live.snapshot_at)}. Readings expire two minutes after the snapshot.`
              : "No current connector readings in this coverage snapshot. Availability is unknown; check the operator before travel."}
          </p>
          <section
            className="nc-reference"
            aria-label="Historical national reference"
          >
            <span>Government reference · 29 July 2026</span>
            <strong>
              {number(data.reference.installed_stations)} installed stations
            </strong>
            <p>
              This historical national total is separate from AYAN’s imported
              records. It does not provide individual locations, current
              availability or a verified count of working stations.
            </p>
            <a
              href={data.reference.source_url}
              target="_blank"
              rel="noreferrer"
            >
              View Ministry of Heavy Industries source ↗
            </a>
          </section>
          <small>
            Coverage checked: {sourceDate(data.checked_at)}. Other operators’
            live coverage is not connected.
          </small>
        </>
      )}
      <footer>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          {query.isFetching ? "Checking…" : "Refresh coverage"}
        </button>
      </footer>
    </dialog>
  );
}
