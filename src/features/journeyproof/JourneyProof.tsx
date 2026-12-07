import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ShieldCheck,
  Route,
  Download,
  Printer,
  Share2,
  RefreshCw,
  Trash2,
  LockKeyhole,
  Check,
} from "lucide-react";
import { PageIntro } from "../../components/workspace/PageIntro";
import { useAuth } from "../../auth/AuthProvider";
import { useActiveVehicle, useVehicle } from "../garage/data";
import { api } from "../../lib/api";
import {
  Readiness,
  Battery,
  EvidenceGuide,
  ReadinessSetup,
} from "./ReadinessStudio";
import { ProofDetails, time, duration, costs } from "./ProofDetails";
import type {
  SavedProof,
  ProofList,
  ProofShare,
  ReceivedProof,
  ProofSummary,
} from "../../../shared/journeyproof";
import "./journeyproof.css";

function Details({ summary }: { summary: ProofSummary }) {
  const vehicle = useVehicle(summary.vehicle.id);
  return <ProofDetails summary={summary} vehicle={vehicle.data} />;
}
export default function JourneyProof() {
  const { session } = useAuth(),
    active = useActiveVehicle(),
    client = useQueryClient();
  const { share } = useParams(),
    [params, setParams] = useSearchParams();
  const proofId = params.get("proof"),
    linkedJourney = params.get("journey");
  const [journey, setJourney] = useState(linkedJourney ?? ""),
    [strategy, setStrategy] = useState<"time" | "distance">(
      params.get("route") === "distance" ? "distance" : "time",
    ),
    [name, setName] = useState("My journey readiness"),
    [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [recipient, setRecipient] = useState(""),
    [days, setDays] = useState<1 | 7>(1),
    [shareId, setShareId] = useState(""),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const user = session?.user.id;
  useEffect(() => {
    let restored: [HTMLDetailsElement, boolean][] = [];
    const before = () => {
      restored = Array.from(
        document.querySelectorAll<HTMLDetailsElement>(".jp-document details"),
      ).map((el) => [el, el.open]);
      restored.forEach(([el]) => {
        el.open = true;
      });
    };
    const after = () => {
      restored.forEach(([el, open]) => {
        el.open = open;
      });
      restored = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      after();
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  const saved = useQuery({
    queryKey: ["journeyproof-list", user, offset],
    queryFn: () => api<ProofList>(`/journeyproof/proofs?offset=${offset}`),
    enabled: !share,
    retry: false,
  });
  const journeys = useQuery({
    queryKey: ["journeys", user, 0],
    queryFn: () =>
      api<{
        journeys: { id: string; name: string }[];
        next_offset: number | null;
      }>("/saferoute/journeys?offset=0"),
    enabled: !share,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["journeyproof", user, proofId],
    queryFn: () => api<SavedProof>(`/journeyproof/proofs/${proofId}`),
    enabled: !!proofId && !share,
    retry: false,
  });
  const received = useQuery({
    queryKey: ["journeyproof-share", user, share],
    queryFn: () =>
      api<{ id: string; expires_at: string; summary: ReceivedProof }>(
        `/journeyproof/shared/${share}`,
      ),
    enabled: !!share,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const shares = useQuery({
    queryKey: ["journeyproof-shares", user, proofId],
    queryFn: () => api<ProofShare[]>(`/journeyproof/proofs/${proofId}/shares`),
    enabled: !!detail.data && !share,
    retry: false,
  });
  async function perform(label: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  function open(row: SavedProof) {
    client.setQueryData(["journeyproof", user, row.id], row);
    setParams({ proof: row.id });
    setShareId("");
  }
  const summary = detail.data?.summary,
    shareLink = shareId
      ? `${location.origin}/app/journeyproof/shared/${shareId}`
      : "";
  return (
    <section className="workspace-content jp-content jp-premium">
      <PageIntro
        eyebrow="JOURNEYPROOF / THE WHOLE PICTURE"
        title={share ? "A journey, shared with you." : "Your trip readiness."}
        description={
          share
            ? "A private, location-free readiness snapshot for your signed-in account."
            : "Your EV, charging stops, costs and backup plan. One honest view before you go."
        }
        icon={<ShieldCheck size={14} />}
        actions={
          !share && (
            <Link className="button button-outline" to="/app/journeys">
              <Route size={16} />
              Plan a journey
            </Link>
          )
        }
      />

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      {share ? (
        <>
          {received.isPending ? (
            <p role="status">Opening private summary…</p>
          ) : received.error ? (
            <div className="jp-panel">
              <h2>This share is unavailable.</h2>
              <p role="alert">{received.error.message}</p>
              <Link to="/app/journeyproof">Open my JourneyProof</Link>
            </div>
          ) : (
            received.data && (
              <>
                <Readiness summary={received.data.summary} now={now} />
                <section className="jp-panel">
                  <span className="jp-private">
                    <LockKeyhole size={14} />
                    Shared only with this account
                  </span>
                  <h2>Journey readiness overview</h2>
                  <div className="jp-shared-stats">
                    <div>
                      <small>Road distance</small>
                      <strong>
                        {(received.data.summary.distance_m / 1000).toFixed(1)}{" "}
                        km
                      </strong>
                    </div>
                    <div>
                      <small>Travel + charging</small>
                      <strong>
                        {duration(received.data.summary.elapsed_s)}
                      </strong>
                    </div>
                    <div>
                      <small>Charging stops</small>
                      <strong>{received.data.summary.stop_count}</strong>
                    </div>
                    <div>
                      <small>Conditional backups</small>
                      <strong>{received.data.summary.backup_count}</strong>
                    </div>
                  </div>
                  <p>
                    {costs(received.data.summary.charging_costs) ||
                      "Charging cost unavailable"}
                    {!received.data.summary.charging_cost_complete
                      ? " · Incomplete subtotal"
                      : ""}
                  </p>
                  <ul>
                    {received.data.summary.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <small>Access expires {time(received.data.expires_at)}</small>
                </section>
                <Battery value={received.data.summary.battery} />
              </>
            )
          )}
        </>
      ) : (
        <>
          <EvidenceGuide />
          <ReadinessSetup
            vehicle={active.vehicle}
            hasSummary={!!summary}
            busy={busy}
            form={{
              journey,
              linkedJourney,
              name,
              strategy,
              onJourney: setJourney,
              onName: setName,
              onStrategy: setStrategy,
              onGenerate: () => {
                void perform("Generating", async () => {
                  const row = await api<SavedProof>("/journeyproof/proofs", {
                    method: "POST",
                    body: JSON.stringify({
                      journey_id: journey,
                      route: strategy,
                      name,
                    }),
                  });
                  open(row);
                  await client.invalidateQueries({
                    queryKey: ["journeyproof-list", user],
                  });
                  setNotice(
                    "JourneyProof generated and saved. Review its assumptions before travel.",
                  );
                });
              },
            }}
            journeys={{
              items: journeys.data?.journeys ?? [],
              loading: journeys.isPending,
              error: journeys.error?.message,
              onRetry: () => {
                void journeys.refetch();
              },
            }}
            library={{
              items: saved.data?.proofs ?? [],
              loading: saved.isPending,
              error: saved.error?.message,
              selectedId: proofId,
              offset,
              nextOffset: saved.data?.next_offset ?? null,
              onPage: setOffset,
              onRetry: () => {
                void saved.refetch();
              },
              onOpen: (p) => {
                if (p.calculation_verified_at === null) {
                  setJourney(p.journey_id ?? "");
                  setParams(p.journey_id ? { journey: p.journey_id } : {});
                  setNotice(
                    "Generate a fresh summary from this journey. This older result has not been verified by secure storage.",
                  );
                  return;
                }
                setParams({ proof: p.id });
                setShareId("");
              },
            }}
          />
          {proofId && detail.isPending && (
            <p role="status">Loading your summary…</p>
          )}
          {detail.error && (
            <p role="alert" className="form-error">
              {detail.error.message}
            </p>
          )}
          {summary && detail.data && (
            <div className="jp-document">
              <div className="jp-document-heading">
                <div>
                  <span className="ws-kicker">YOUR JOURNEYPROOF</span>
                  <h2>{detail.data.name}</h2>
                </div>
                <div className="jp-document-actions">
                  <button
                    className="button button-outline"
                    disabled={!!busy}
                    onClick={() =>
                      void perform("Exporting", async () => {
                        const data = await api<SavedProof>(
                          `/journeyproof/proofs/${proofId}`,
                        );
                        const blob = new Blob(
                          [
                            JSON.stringify(
                              {
                                version: "ayan-private-export-1",
                                name: data.name,
                                summary: data.summary,
                              },
                              null,
                              2,
                            ),
                          ],
                          { type: "application/json" },
                        );
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = "ayan-journeyproof.json";
                        link.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                        setNotice(
                          "Private export downloaded. It includes your route and vehicle details; keep it secure.",
                        );
                      })
                    }
                  >
                    <Download size={15} />
                    Export JSON
                  </button>
                  <button
                    className="button button-outline"
                    onClick={() => window.print()}
                  >
                    <Printer size={15} />
                    Print / PDF
                  </button>
                </div>
              </div>
              <Readiness summary={summary} now={now} />
              <Details summary={summary} />
              <section className="jp-panel jp-review-actions">
                <div>
                  <h2>Changed plans?</h2>
                  <p>
                    Refresh from your saved route to generate a new summary.
                    Existing shared snapshots retain their original evidence.
                  </p>
                </div>
                <div>
                  {detail.data.journey_id ? (
                    <Link
                      className="button button-yellow"
                      to={`/app/journeyproof?journey=${detail.data.journey_id}&route=${summary.route.strategy}`}
                      onClick={() => {
                        setJourney(detail.data!.journey_id!);
                        setName(detail.data!.name);
                        setStrategy(
                          summary.route.strategy === "distance"
                            ? "distance"
                            : "time",
                        );
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      <RefreshCw size={15} />
                      Prepare a new check
                    </Link>
                  ) : (
                    <p>
                      The source journey was deleted. Save a new plan first.
                    </p>
                  )}
                  {detail.data.journey_id && (
                    <Link
                      className="button button-outline"
                      to={`/app/journeys?journey=${detail.data.journey_id}`}
                    >
                      Edit / simulate in SafeRoute <ArrowUpRight size={15} />
                    </Link>
                  )}
                </div>
              </section>
              <section className="jp-panel jp-sharing">
                <div className="jp-panel-title">
                  <Share2 size={19} />
                  <h2>Share the readiness. Keep the details private.</h2>
                </div>
                <p>
                  The recipient must sign in to the specific AYAN account you
                  choose. Shared views omit exact locations, departure time,
                  vehicle and station names, account identity and private notes.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void perform("Sharing", async () => {
                      const row = await api<ProofShare>(
                        `/journeyproof/proofs/${proofId}/shares`,
                        {
                          method: "POST",
                          body: JSON.stringify({
                            recipient_id: recipient,
                            days,
                          }),
                        },
                      );
                      setShareId(row.id);
                      setRecipient("");
                      await shares.refetch();
                      setNotice(
                        "Private access created. Copy the link and send it to your chosen recipient.",
                      );
                    });
                  }}
                >
                  <label>
                    Recipient AYAN account ID
                    <input
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      required
                      pattern="[0-9a-fA-F-]{36}"
                      placeholder="Ask the recipient to copy this from Settings"
                    />
                  </label>
                  <label>
                    Access expires
                    <select
                      value={days}
                      onChange={(e) => setDays(Number(e.target.value) as 1 | 7)}
                    >
                      <option value={1}>In 1 day</option>
                      <option value={7}>In 7 days</option>
                    </select>
                  </label>
                  <button className="button button-yellow" disabled={!!busy}>
                    <LockKeyhole size={15} />
                    Create private link
                  </button>
                </form>
                {shareLink && (
                  <label className="jp-share-url">
                    Private share link
                    <input
                      aria-label="Private share link"
                      value={shareLink}
                      readOnly
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      className="button button-outline"
                      onClick={() =>
                        void perform("Copying", async () => {
                          await navigator.clipboard.writeText(shareLink);
                          setNotice("Private share link copied.");
                        })
                      }
                    >
                      <Check size={14} />
                      Copy link
                    </button>
                  </label>
                )}
                {shares.error && <p role="alert">{shares.error.message}</p>}
                {shares.data && shares.data.length > 0 && (
                  <ul className="jp-share-list">
                    {shares.data.map((s) => (
                      <li key={s.id}>
                        <div>
                          <strong>Recipient {s.recipient_id}</strong>
                          <small>
                            {Date.parse(s.expires_at) <= now
                              ? "Expired"
                              : "Expires"}{" "}
                            {time(s.expires_at)}
                          </small>
                        </div>
                        <button
                          className="button button-outline"
                          disabled={!!busy}
                          onClick={() =>
                            void perform("Revoking", async () => {
                              await api(
                                `/journeyproof/proofs/${proofId}/shares/${s.id}`,
                                { method: "DELETE" },
                              );
                              if (shareId === s.id) setShareId("");
                              await shares.refetch();
                              setNotice("Access revoked.");
                            })
                          }
                        >
                          Revoke access
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="jp-panel jp-delete">
                <div>
                  <h3>Delete this summary</h3>
                  <p>
                    This also revokes its shares. Your saved SafeRoute journey
                    stays available.
                  </p>
                </div>
                <button
                  className="button button-outline"
                  disabled={!!busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete this JourneyProof and revoke its shared access?",
                      )
                    )
                      void perform("Deleting", async () => {
                        await api(`/journeyproof/proofs/${proofId}`, {
                          method: "DELETE",
                        });
                        client.removeQueries({
                          queryKey: ["journeyproof", user, proofId],
                        });
                        setParams({});
                        setShareId("");
                        await client.invalidateQueries({
                          queryKey: ["journeyproof-list", user],
                        });
                        setNotice("Summary deleted and shares revoked.");
                      });
                  }}
                >
                  <Trash2 size={15} />
                  Delete summary
                </button>
              </section>
            </div>
          )}
        </>
      )}
    </section>
  );
}
