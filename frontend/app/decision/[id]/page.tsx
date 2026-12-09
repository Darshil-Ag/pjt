"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import HITLModal from "@/components/HITLModal";
import ProgressTracker from "@/components/ProgressTracker";
import {
  DecisionHero,
  AgentBreakdownTable,
  AgentRadarChart,
  BoardTranscript,
  VersionInfo,
  SensitivitySweep,
  MarketIntelCard,
  ExtraAgentsBadge,
} from "@/components/Dashboard";
import { getDecision, getEvaluationStatus, updateEvaluationOutcome } from "@/lib/api";
import type { DecisionTrace, ProgressResponse } from "@/lib/api";
import { RefreshCw, Copy, CheckCircle2 } from "lucide-react";
import ReportGenerator from "@/components/ReportGenerator";


const SECTION_TABS = ["Overview", "Agents", "Evidence", "Transcript", "Reproducibility"] as const;
type Tab = (typeof SECTION_TABS)[number];

const POLL_INTERVAL_MS = 2000;

export default function DecisionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [trace, setTrace] = useState<DecisionTrace | null>(null);
  const [loadingTrace, setLoadingTrace] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("Overview");
  const [copied, setCopied] = useState(false);
  const [outcomeStatus, setOutcomeStatus] = useState<string>("PENDING_VALIDATION");
  const [updatingOutcome, setUpdatingOutcome] = useState(false);
  const [outcomeSuccessMsg, setOutcomeSuccessMsg] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch decision trace (only once status is "complete") ───────────────────
  async function fetchTrace() {
    setLoadingTrace(true);
    setTraceError(null);
    try {
      const data = await getDecision(id);
      setTrace(data);
      if (data.outcome_status) {
        setOutcomeStatus(data.outcome_status);
      }
    } catch (err) {
      setTraceError(err instanceof Error ? err.message : "Failed to load decision trace.");
    } finally {
      setLoadingTrace(false);
    }
  }

  // ── Poll /status/{id} while evaluation is in-progress ─────────────────────
  async function pollStatus() {
    try {
      const p = await getEvaluationStatus(id);
      setProgress(p);

      if (p.status === "complete") {
        stopPolling();
        await fetchTrace();
      } else if (p.status === "error") {
        stopPolling();
      }
      // "hitl_pending" keeps polling so we can detect resume
    } catch (err) {
      // 404 means the ID was never registered (bad URL); stop polling
      if (err instanceof Error && err.message.includes("404")) {
        stopPolling();
        setTraceError("Evaluation not found. The ID may be invalid or the server restarted.");
      }
      // Other errors (network blip) — keep polling silently
    }
  }

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  useEffect(() => {
    // Kick off first poll immediately, then every 2 seconds
    pollStatus();
    pollRef.current = setInterval(pollStatus, POLL_INTERVAL_MS);
    return () => stopPolling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ── Handlers ─────────────────────────────────────────────────────────────────
  function copyId() {
    navigator.clipboard.writeText(id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleHITLResolved() {
    // Resume polling after HITL answer submitted
    if (!pollRef.current) {
      pollRef.current = setInterval(pollStatus, POLL_INTERVAL_MS);
    }
  }

  // ── Derived state ─────────────────────────────────────────────────────────
  const isTerminal = progress?.status === "complete" || progress?.status === "error";
  const isHITLPending = progress?.status === "hitl_pending";
  const showTracker = progress && progress.status !== "complete";
  const showDashboard = !!trace;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      <Navbar />
      <main>
        <div className="container" style={{ padding: "var(--space-8) var(--space-6)" }}>

          {/* Header row */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "var(--space-8)", gap: "var(--space-4)", flexWrap: "wrap" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
                <button className="btn btn-ghost btn-sm" style={{ padding: "2px 8px", fontSize: "0.78rem" }} onClick={() => router.push("/")}>
                  ← Home
                </button>
                <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>/</span>
                <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>Decision Report</span>
              </div>
              <h1 style={{
                fontSize: "clamp(1.5rem, 3vw, 2rem)",
                marginBottom: "var(--space-2)",
                background: "linear-gradient(135deg, var(--text-primary), var(--text-secondary))",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}>AIRB Decision Report</h1>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <code style={{ fontFamily: "JetBrains Mono, monospace", fontSize: "0.72rem", color: "var(--text-muted)", letterSpacing: "0.02em" }}>
                  {id}
                </code>
                <button id="copy-eval-id" className="btn-ghost btn" style={{ padding: "2px 6px" }} onClick={copyId}>
                  {copied ? <CheckCircle2 size={12} color="var(--success)" /> : <Copy size={12} />}
                </button>
              </div>
            </div>
            <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", alignItems: "center" }}>
              {isTerminal && trace && (
                <ReportGenerator trace={trace} />
              )}
              {isTerminal && (
                <button
                  id="refresh-decision"
                  className="btn btn-secondary btn-sm"
                  onClick={() => { setLoadingTrace(true); fetchTrace(); }}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
              )}
              <button id="new-evaluation" className="btn btn-primary btn-sm" onClick={() => router.push("/")}>
                + New Pitch
              </button>
            </div>
          </div>

          {/* Progress tracker — shown while pipeline is running */}
          {showTracker && progress && (
            <div className="fade-in" style={{ marginBottom: "var(--space-6)" }}>
              <ProgressTracker progress={progress} />
            </div>
          )}

          {/* HITL Modal */}
          {isHITLPending && (
            <HITLModal
              evaluationId={id}
              question={
                progress?.hitl_question ||
                trace?.hitl_question ||
                "The review board detected significant disagreement between domain specialists. Please provide additional clarification to resolve the conflict."
              }
              onResolved={handleHITLResolved}
            />
          )}

          {/* Trace loading state */}
          {loadingTrace && !trace && (
            <div style={{ textAlign: "center", padding: "var(--space-20)" }}>
              <div style={{ position: "relative", display: "inline-block", marginBottom: "var(--space-6)" }}>
                <div className="spinner" style={{ width: 48, height: 48 }} />
                <div style={{
                  position: "absolute", inset: 0, display: "flex",
                  alignItems: "center", justifyContent: "center",
                  fontSize: "1.2rem",
                }}>⚖️</div>
              </div>
              <h3 style={{ marginBottom: "var(--space-2)", background: "linear-gradient(135deg, var(--text-primary), var(--text-secondary))", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Loading Decision Trace</h3>
              <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>Fetching evaluation results from the backend…</p>
            </div>
          )}

          {/* Trace error */}
          {traceError && (
            <div style={{
              padding: "var(--space-8)", borderRadius: "var(--radius-lg)",
              background: "rgba(239, 68, 68, 0.06)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              color: "var(--danger)", textAlign: "center",
              boxShadow: "0 0 24px var(--danger-glow)",
            }}>
              <p style={{ fontWeight: 600, marginBottom: "var(--space-2)" }}>Evaluation Not Found</p>
              <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>{traceError}</p>
              <button className="btn btn-primary btn-sm" style={{ marginTop: "var(--space-4)" }} onClick={() => router.push("/")}>
                Start New Pitch
              </button>
            </div>
          )}

          {/* Dashboard — shown once trace is loaded */}
          {showDashboard && (
            <>
              {/* Decision hero */}
              {trace.decision && (
                <div className="card glow-border fade-in" style={{ marginBottom: "var(--space-6)" }}>
                  <DecisionHero trace={trace} />
                </div>
              )}

              {/* Submitted Startup Pitch Card */}
              {trace.startup_pitch && (
                <div className="card fade-in" style={{
                  marginBottom: "var(--space-6)",
                  background: "rgba(15, 21, 35, 0.6)",
                  border: "1px solid var(--border)",
                  padding: "var(--space-5) var(--space-6)",
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--accent-300)" }}>
                      📝 Submitted Startup Pitch
                    </span>
                    {Boolean(trace.digital_twin?.industry) && (
                      <span style={{
                        fontSize: "0.75rem", padding: "2px 10px", borderRadius: "999px",
                        background: "rgba(99,102,241,0.15)", color: "#818cf8", border: "1px solid rgba(99,102,241,0.3)"
                      }}>
                        {String(trace.digital_twin!.industry)}
                      </span>
                    )}
                  </div>
                  <p style={{
                    margin: 0,
                    fontSize: "0.88rem",
                    lineHeight: 1.65,
                    color: "var(--text-secondary)",
                    whiteSpace: "pre-wrap",
                  }}>
                    {trace.startup_pitch}
                  </p>
                </div>
              )}

              {/* Lifecycle Outcome Tracker (Self-Growing DB Feedback Loop) */}
              <div className="card fade-in" style={{
                marginBottom: "var(--space-6)",
                background: "rgba(18, 24, 38, 0.75)",
                border: "1px solid var(--border)",
                padding: "var(--space-4) var(--space-6)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-4)",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                  <span style={{ fontSize: "1.25rem" }}>🌱</span>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                      <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "0.02em" }}>
                        Startup Lifecycle Outcome Tracker
                      </span>
                      <span style={{
                        fontSize: "0.7rem",
                        padding: "1px 8px",
                        borderRadius: "999px",
                        background: "rgba(34,197,94,0.12)",
                        color: "#4ade80",
                        border: "1px solid rgba(34,197,94,0.25)",
                        fontWeight: 600,
                      }}>
                        Self-Growing DB
                      </span>
                    </div>
                    <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      Records real-world venture trajectory to calibrate future board decisions and precedents.
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                  {outcomeSuccessMsg && (
                    <span style={{ fontSize: "0.78rem", color: "var(--success)", display: "flex", alignItems: "center", gap: "4px" }}>
                      <CheckCircle2 size={13} /> Updated in DB
                    </span>
                  )}
                  <select
                    id="outcome-status-select"
                    value={outcomeStatus}
                    disabled={updatingOutcome}
                    onChange={async (e) => {
                      const newStatus = e.target.value;
                      setOutcomeStatus(newStatus);
                      setUpdatingOutcome(true);
                      try {
                        await updateEvaluationOutcome(trace.evaluation_id, newStatus);
                        setOutcomeSuccessMsg(true);
                        setTimeout(() => setOutcomeSuccessMsg(false), 2500);
                      } catch (err) {
                        console.error("Failed to update outcome:", err);
                      } finally {
                        setUpdatingOutcome(false);
                      }
                    }}
                    style={{
                      background: "var(--surface)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-hover)",
                      borderRadius: "var(--radius-sm)",
                      padding: "6px 12px",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      outline: "none",
                    }}
                  >
                    <option value="PENDING_VALIDATION">⏳ Pending Validation (Active Evaluation)</option>
                    <option value="SEED_FUNDED">🚀 Seed Funded (Raised Capital)</option>
                    <option value="GROWTH_FUNDED">🦄 Growth Funded (Series A+)</option>
                    <option value="OPERATIONAL_PROFITABLE">💼 Bootstrapped & Operational</option>
                    <option value="PIVOTED">🔄 Pivoted Business Model</option>
                    <option value="SHUTDOWN">🛑 Dormant / Shutdown</option>
                    <option value="ACQUIRED">🏆 Acquired / Exited</option>
                  </select>
                </div>
              </div>

              {/* Tabs */}
              <div style={{
                display: "flex", gap: "var(--space-1)",
                borderBottom: "1px solid var(--border-subtle)",
                marginBottom: "var(--space-6)",
                overflowX: "auto",
              }}>
                {SECTION_TABS.map(tab => (
                  <button
                    key={tab}
                    id={`tab-${tab.toLowerCase()}`}
                    className="btn btn-ghost"
                    onClick={() => setActiveTab(tab)}
                    style={{
                      borderBottom: activeTab === tab ? "2px solid var(--accent-400)" : "2px solid transparent",
                      borderRadius: 0,
                      color: activeTab === tab ? "var(--accent-300)" : "var(--text-muted)",
                      fontWeight: activeTab === tab ? 700 : 400,
                      paddingBottom: "var(--space-3)",
                      fontSize: "0.85rem",
                      letterSpacing: activeTab === tab ? "0.01em" : 0,
                      transition: "color var(--t-fast), border-color var(--t-fast)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="fade-in" key={activeTab}>

                {/* ── Overview ── */}
                {activeTab === "Overview" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "var(--space-6)" }}>
                      <div className="card">
                        <h3 style={{ marginBottom: "var(--space-6)" }}>Risk Radar</h3>
                        <AgentRadarChart trace={trace} />
                      </div>
                      <div className="card" style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
                        <h3>Key Metrics</h3>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
                          {[
                            { label: "Final Score", value: typeof trace.final_score === "number" ? `${trace.final_score.toFixed(1)}` : "—", sub: `± ${(trace.final_score_uncertainty ?? 0).toFixed(1)} uncertainty` },
                            { label: "Confidence", value: typeof trace.final_confidence === "number" ? `${(trace.final_confidence * 100).toFixed(1)}%` : "—", sub: "C_final = Σ(Wᵢ·Cᵢ)" },
                            { label: "Conflict Index", value: typeof trace.conflict_index === "number" ? trace.conflict_index.toFixed(2) : "—", sub: "CI = Var(S₁…S₅)" },
                            { label: "HITL Triggered", value: trace.hitl_triggered ? "Yes" : "No", sub: typeof trace.hitl_effectiveness === "number" ? `Δ CI = ${trace.hitl_effectiveness.toFixed(2)}` : "" },
                          ].map(m => (
                            <div key={m.label} className="metric-card">
                              <span className="metric-label">{m.label}</span>
                              <span className="metric-value" style={{ fontSize: "1.5rem" }}>{m.value}</span>
                              {m.sub && <span className="metric-sub">{m.sub}</span>}
                            </div>
                          ))}
                        </div>
                        {trace.red_team_flag && (
                          <>
                            <div className="divider" />
                            <div style={{ padding: "var(--space-4)", borderRadius: "var(--radius-md)", background: "rgba(248,81,73,0.08)", border: "1px solid var(--danger)" }}>
                              <p style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--danger)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "var(--space-2)" }}>
                                🛡️ Red Team — {trace.red_team_severity?.toUpperCase()} Severity
                              </p>
                              <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", margin: 0 }}>{trace.red_team_reasoning}</p>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    <MarketIntelCard trace={trace} />
                  </div>
                )}

                {/* ── Agents ── */}
                {activeTab === "Agents" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
                    <ExtraAgentsBadge trace={trace} />
                    <div className="card">
                      <h3 style={{ marginBottom: "var(--space-5)" }}>Agent Score Breakdown</h3>
                      <AgentBreakdownTable trace={trace} />
                    </div>
                    <MarketIntelCard trace={trace} />
                    {trace.sensitivity_sweep && trace.sensitivity_sweep.by_domain && Object.keys(trace.sensitivity_sweep.by_domain).length > 0 && (
                      <div className="card">
                        <h3 style={{ marginBottom: "var(--space-2)" }}>Assumption Sensitivity Sweep</h3>
                        <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "var(--space-5)" }}>
                          Re-ran fusion across ±20% / ±10% weight perturbations per domain. Decision flips are highlighted.
                        </p>
                        <SensitivitySweep trace={trace} />
                      </div>
                    )}
                  </div>
                )}

                {/* ── Evidence ── */}
                {activeTab === "Evidence" && (
                  <div className="card">
                    <h3 style={{ marginBottom: "var(--space-2)" }}>Retrieved Historical Cases</h3>
                    <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "var(--space-5)" }}>
                      These are the most similar historical precedent cases retrieved from ChromaDB to anchor agent reasoning.
                    </p>
                    {trace.retrieved_cases && trace.retrieved_cases.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
                        {trace.retrieved_cases.map((c, i) => {
                          const cid = String(c.case_id ?? `case_${i + 1}`);
                          const outcome = String(c.outcome ?? "unknown").toLowerCase();
                          const risk = String(c.primary_risk_category ?? "General");
                          const summary = String(c.root_cause_summary ?? "");
                          const rawText = String(c.raw_text ?? "");
                          const industry = c.industry ? String(c.industry) : null;
                          const similarity = typeof c.similarity_score === "number"
                            ? (c.similarity_score * 100).toFixed(1) + "%"
                            : null;

                          const isLiveSignal = cid.startsWith("live_") || String(c.split ?? "") === "live_market" || outcome === "unknown";

                          return (
                            <div key={cid} className="card" style={{ padding: "var(--space-4)", background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-2)", flexWrap: "wrap", gap: "var(--space-2)" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                                  <code style={{ fontFamily: "JetBrains Mono, monospace", fontSize: "0.85rem", color: "var(--accent-300)", fontWeight: 600 }}>
                                    {cid}
                                  </code>
                                  {industry && (
                                    <span style={{ fontSize: "0.75rem", padding: "2px 8px", borderRadius: "999px", background: "var(--bg-base)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}>
                                      {industry}
                                    </span>
                                  )}
                                  <span className={`domain-chip ${risk.toLowerCase()}`}>
                                    {risk} Risk
                                  </span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                                  {similarity && (
                                    <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                                      Similarity: <strong style={{ color: "var(--text-secondary)" }}>{similarity}</strong>
                                    </span>
                                  )}
                                  {isLiveSignal ? (
                                    <span className="badge" style={{
                                      background: "rgba(14, 165, 233, 0.15)",
                                      color: "#38bdf8",
                                      border: "1px solid rgba(14, 165, 233, 0.35)",
                                      fontWeight: 600,
                                      letterSpacing: "0.04em",
                                    }}>
                                      🌐 LIVE MARKET SIGNAL
                                    </span>
                                  ) : (
                                    <span className={`badge ${outcome === "success" ? "badge-proceed" : outcome === "failed" ? "badge-highrisk" : "badge-review"}`}>
                                      {outcome.toUpperCase()}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {summary && (
                                <p style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-primary)", marginBottom: "var(--space-2)" }}>
                                  {summary}
                                </p>
                              )}
                              {rawText && (
                                <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.6, margin: 0 }}>
                                  {rawText}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : trace.retrieved_case_ids?.length ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
                        {trace.retrieved_case_ids.map(cid => (
                          <div key={cid} className="evidence-card">
                            <code style={{ fontFamily: "JetBrains Mono, monospace", fontSize: "0.8rem", color: "var(--accent-300)" }}>{cid}</code>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>No historical grounding cases retrieved for this evaluation.</p>
                    )}
                  </div>
                )}

                {/* ── Transcript ── */}
                {activeTab === "Transcript" && (
                  <div className="card">
                    <h3 style={{ marginBottom: "var(--space-5)" }}>Board Transcript</h3>
                    <BoardTranscript trace={trace} />
                  </div>
                )}

                {/* ── Reproducibility ── */}
                {activeTab === "Reproducibility" && (
                  <div className="card">
                    <h3 style={{ marginBottom: "var(--space-5)" }}>Version Snapshot (F-17)</h3>
                    <VersionInfo trace={trace} />
                    <div className="divider" style={{ margin: "var(--space-6) 0" }} />
                    <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                      Use <code style={{ fontFamily: "JetBrains Mono, monospace" }}>GET /replay/{id}</code> to
                      reconstruct this exact decision without re-invoking any LLM (SRS F-17).
                    </p>
                  </div>
                )}

              </div>
            </>
          )}
        </div>
      </main>
    </>
  );
}
