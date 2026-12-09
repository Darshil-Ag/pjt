"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import { listEvaluations, updateEvaluationOutcome } from "@/lib/api";
import { Database, ExternalLink, RefreshCw, CheckCircle2 } from "lucide-react";

interface EvalSummary {
  evaluation_id: string;
  company_name: string;
  domain: string;
  decision: string;
  final_score: number;
  final_confidence: number;
  outcome_status: string;
  outcome_notes: string;
  outcome_updated_at: string | null;
  created_at: string;
}

export default function EvaluationsPage() {
  const [evals, setEvals] = useState<EvalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedId, setUpdatedId] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const data = await listEvaluations(100);
      setEvals(data);
    } catch (err) {
      console.error("Failed to load evaluations:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleOutcomeChange(id: string, newStatus: string) {
    try {
      await updateEvaluationOutcome(id, newStatus);
      setEvals(prev =>
        prev.map(item =>
          item.evaluation_id === id ? { ...item, outcome_status: newStatus } : item
        )
      );
      setUpdatedId(id);
      setTimeout(() => setUpdatedId(null), 2000);
    } catch (err) {
      console.error("Failed to update outcome:", err);
    }
  }

  return (
    <>
      <Navbar />
      <main>
        <div className="container" style={{ padding: "var(--space-8) var(--space-6)" }}>
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-8)", flexWrap: "wrap", gap: "var(--space-4)" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
                <Link href="/" className="btn btn-ghost btn-sm" style={{ padding: "2px 8px", fontSize: "0.78rem" }}>
                  ← Home
                </Link>
                <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>/</span>
                <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>Evaluations Database</span>
              </div>
              <h1 style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", margin: "var(--space-2) 0" }}>
                <Database size={28} color="var(--accent-400)" />
                Historical Evaluations & Outcome Database
              </h1>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", margin: 0 }}>
                Persisted in local SQLite (<code>backend/data/store.sqlite</code>) — records full board deliberation traces and tracks real-world startup trajectory.
              </p>
            </div>

            <button onClick={loadData} className="btn btn-secondary btn-sm" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
            </button>
          </div>

          {/* Quick Metrics */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-4)", marginBottom: "var(--space-8)" }}>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <span className="metric-label">Total Evaluated Startups</span>
              <span className="metric-value" style={{ fontSize: "1.8rem" }}>{evals.length}</span>
              <span className="metric-sub">Stored in evaluations table</span>
            </div>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <span className="metric-label">Approved (Proceed)</span>
              <span className="metric-value" style={{ fontSize: "1.8rem", color: "var(--success)" }}>
                {evals.filter(e => e.decision?.toUpperCase() === "PROCEED").length}
              </span>
              <span className="metric-sub">Score ≥ 60.0 & C_final ≥ 0.40</span>
            </div>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <span className="metric-label">Review / Abstain</span>
              <span className="metric-value" style={{ fontSize: "1.8rem", color: "var(--warning)" }}>
                {evals.filter(e => e.decision?.toUpperCase() === "REVIEW").length}
              </span>
              <span className="metric-sub">Uncertainty or Red Team flag</span>
            </div>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <span className="metric-label">Self-Growing Loop</span>
              <span className="metric-value" style={{ fontSize: "1.8rem", color: "var(--accent-300)" }}>Active</span>
              <span className="metric-sub">Live search upsert to ChromaDB</span>
            </div>
          </div>

          {/* Table */}
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="data-table" style={{ width: "100%", textAlign: "left", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", color: "var(--text-muted)", fontSize: "0.78rem", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Startup / Pitch</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Industry</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Verdict</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Calibrated Score</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Real-World Outcome (Self-Growing DB)</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Date</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "var(--space-8)", textAlign: "center", color: "var(--text-muted)" }}>
                      Loading database records…
                    </td>
                  </tr>
                ) : evals.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "var(--space-8)", textAlign: "center", color: "var(--text-muted)" }}>
                      No evaluations recorded yet. Run an evaluation from the home page!
                    </td>
                  </tr>
                ) : (
                  evals.map((row) => {
                    const dec = row.decision?.toUpperCase() ?? "REVIEW";
                    const badgeClass = dec === "PROCEED" ? "badge-proceed" : dec === "HIGH-RISK" ? "badge-highrisk" : "badge-review";
                    return (
                      <tr key={row.evaluation_id} style={{ borderBottom: "1px solid var(--border-subtle)", fontSize: "0.85rem" }}>
                        <td style={{ padding: "var(--space-3) var(--space-4)", maxWidth: "260px" }}>
                          <strong style={{ color: "var(--text-primary)", display: "block" }}>{row.company_name}</strong>
                          <code style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>{row.evaluation_id.slice(0, 8)}…</code>
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-secondary)" }}>
                          {row.domain || "—"}
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                          <span className={`badge ${badgeClass}`}>{dec}</span>
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 700 }}>
                          {typeof row.final_score === "number" ? row.final_score.toFixed(1) : "—"} / 100
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                            <select
                              value={row.outcome_status}
                              onChange={(e) => handleOutcomeChange(row.evaluation_id, e.target.value)}
                              style={{
                                background: "var(--surface)",
                                color: "var(--text-primary)",
                                border: "1px solid var(--border)",
                                borderRadius: "var(--radius-sm)",
                                padding: "4px 8px",
                                fontSize: "0.78rem",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              <option value="PENDING_VALIDATION">⏳ Pending Validation</option>
                              <option value="SEED_FUNDED">🚀 Seed Funded</option>
                              <option value="GROWTH_FUNDED">🦄 Growth Funded</option>
                              <option value="OPERATIONAL_PROFITABLE">💼 Bootstrapped</option>
                              <option value="PIVOTED">🔄 Pivoted</option>
                              <option value="SHUTDOWN">🛑 Shutdown</option>
                              <option value="ACQUIRED">🏆 Acquired</option>
                            </select>
                            {updatedId === row.evaluation_id && (
                              <CheckCircle2 size={14} color="var(--success)" />
                            )}
                          </div>
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-muted)", fontSize: "0.78rem" }}>
                          {row.created_at ? new Date(row.created_at).toLocaleDateString() : "—"}
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                          <Link href={`/decision/${row.evaluation_id}`} className="btn btn-ghost btn-sm" style={{ padding: "4px 8px", fontSize: "0.78rem", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            View Memo <ExternalLink size={12} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </>
  );
}
