"""
Local SQLite Store — Persists HITL state and completed evaluations (F-09, F-17).
Replaces the Supabase dependency with a zero-config local database.
"""

from __future__ import annotations

import json
import logging
import sqlite3
from pathlib import Path
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "data" / "store.sqlite"

def _get_conn():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with _get_conn() as conn:
        conn.execute('''
            CREATE TABLE IF NOT EXISTS hitl_checkpoints (
                evaluation_id TEXT PRIMARY KEY,
                state_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        conn.execute('''
            CREATE TABLE IF NOT EXISTS evaluations (
                evaluation_id TEXT PRIMARY KEY,
                result_json TEXT NOT NULL,
                outcome_status TEXT DEFAULT 'PENDING_VALIDATION',
                outcome_notes TEXT DEFAULT '',
                outcome_updated_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Migrate existing evaluations table if columns are missing
        existing_cols = [c["name"] for c in conn.execute("PRAGMA table_info(evaluations)").fetchall()]
        if "outcome_status" not in existing_cols:
            conn.execute("ALTER TABLE evaluations ADD COLUMN outcome_status TEXT DEFAULT 'PENDING_VALIDATION'")
        if "outcome_notes" not in existing_cols:
            conn.execute("ALTER TABLE evaluations ADD COLUMN outcome_notes TEXT DEFAULT ''")
        if "outcome_updated_at" not in existing_cols:
            conn.execute("ALTER TABLE evaluations ADD COLUMN outcome_updated_at TIMESTAMP")
        conn.commit()

# Initialize tables on module import
init_db()


# ── HITL Checkpoints (F-09) ───────────────────────────────────────────────────

async def save_hitl_state(evaluation_id: str, state_dict: dict) -> None:
    """Persist graph state to SQLite before pausing for human input."""
    logger.info(f"[{evaluation_id}] Saving HITL state to SQLite...")
    try:
        state_json = json.dumps(state_dict)
        with _get_conn() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO hitl_checkpoints (evaluation_id, state_json) VALUES (?, ?)",
                (evaluation_id, state_json)
            )
            conn.commit()
    except Exception as exc:
        logger.error(f"[{evaluation_id}] Failed to save HITL state: {exc}")
        raise

async def load_hitl_state(evaluation_id: str) -> Optional[dict]:
    """Load paused graph state from SQLite upon user response."""
    try:
        with _get_conn() as conn:
            row = conn.execute(
                "SELECT state_json FROM hitl_checkpoints WHERE evaluation_id = ?",
                (evaluation_id,)
            ).fetchone()
            if row:
                return json.loads(row["state_json"])
            return None
    except Exception as exc:
        logger.error(f"[{evaluation_id}] Failed to load HITL state: {exc}")
        return None

async def delete_hitl_state(evaluation_id: str) -> None:
    """Delete the checkpoint once successfully resumed."""
    try:
        with _get_conn() as conn:
            conn.execute("DELETE FROM hitl_checkpoints WHERE evaluation_id = ?", (evaluation_id,))
            conn.commit()
    except Exception as exc:
        logger.warning(f"[{evaluation_id}] Failed to delete HITL checkpoint: {exc}")


# ── Completed Evaluations (F-17) ───────────────────────────────────────────────

def save_evaluation_result(
    evaluation_id: str,
    result_dict: dict,
    outcome_status: str = "PENDING_VALIDATION",
    outcome_notes: str = ""
) -> None:
    """Persist a completed evaluation trace to SQLite with lifecycle outcome status."""
    try:
        # Keep result_dict in sync with outcome fields
        result_dict["outcome_status"] = result_dict.get("outcome_status", outcome_status)
        result_dict["outcome_notes"] = result_dict.get("outcome_notes", outcome_notes)
        result_json = json.dumps(result_dict)
        with _get_conn() as conn:
            conn.execute(
                """
                INSERT INTO evaluations (evaluation_id, result_json, outcome_status, outcome_notes)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(evaluation_id) DO UPDATE SET
                    result_json = excluded.result_json,
                    outcome_status = COALESCE(evaluations.outcome_status, excluded.outcome_status),
                    outcome_notes = COALESCE(evaluations.outcome_notes, excluded.outcome_notes)
                """,
                (evaluation_id, result_json, outcome_status, outcome_notes)
            )
            conn.commit()
    except Exception as exc:
        logger.error(f"[{evaluation_id}] Failed to save evaluation result: {exc}")

def load_evaluation_result(evaluation_id: str) -> Optional[dict]:
    """Load a completed evaluation trace from SQLite, including outcome status and notes."""
    try:
        with _get_conn() as conn:
            row = conn.execute(
                """
                SELECT evaluation_id, result_json, outcome_status, outcome_notes, outcome_updated_at, created_at
                FROM evaluations
                WHERE evaluation_id = ?
                """,
                (evaluation_id,)
            ).fetchone()
            if row:
                data = json.loads(row["result_json"])
                data["outcome_status"] = row["outcome_status"] or data.get("outcome_status", "PENDING_VALIDATION")
                data["outcome_notes"] = row["outcome_notes"] or data.get("outcome_notes", "")
                data["outcome_updated_at"] = row["outcome_updated_at"]
                data["created_at"] = row["created_at"]
                return data
            return None
    except Exception as exc:
        logger.error(f"[{evaluation_id}] Failed to load evaluation result: {exc}")
        return None

def update_evaluation_outcome(
    evaluation_id: str,
    outcome_status: str,
    outcome_notes: str = ""
) -> bool:
    """
    Update the real-world outcome status (e.g. SEED_FUNDED, PIVOTED, SHUTDOWN)
    for an evaluated startup idea.
    """
    try:
        with _get_conn() as conn:
            row = conn.execute(
                "SELECT result_json FROM evaluations WHERE evaluation_id = ?",
                (evaluation_id,)
            ).fetchone()
            if not row:
                return False

            data = json.loads(row["result_json"])
            data["outcome_status"] = outcome_status
            data["outcome_notes"] = outcome_notes
            updated_json = json.dumps(data)

            conn.execute(
                """
                UPDATE evaluations
                SET outcome_status = ?, outcome_notes = ?, outcome_updated_at = CURRENT_TIMESTAMP, result_json = ?
                WHERE evaluation_id = ?
                """,
                (outcome_status, outcome_notes, updated_json, evaluation_id)
            )
            conn.commit()
            return True
    except Exception as exc:
        logger.error(f"[{evaluation_id}] Failed to update outcome status: {exc}")
        return False

def list_all_evaluations(limit: int = 50) -> list[dict]:
    """List evaluations with their outcome tracking status."""
    try:
        with _get_conn() as conn:
            rows = conn.execute(
                """
                SELECT evaluation_id, outcome_status, outcome_notes, outcome_updated_at, created_at, result_json
                FROM evaluations
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (limit,)
            ).fetchall()
            summaries = []
            for r in rows:
                try:
                    res = json.loads(r["result_json"])
                    pitch = res.get("startup_pitch", "")
                    digital_twin = res.get("digital_twin", {})
                    company_name = digital_twin.get("company_name", "") or (pitch[:40] + "..." if pitch else "Unnamed Startup")
                    summaries.append({
                        "evaluation_id": r["evaluation_id"],
                        "company_name": company_name,
                        "domain": digital_twin.get("domain", "") or digital_twin.get("industry", ""),
                        "decision": res.get("decision", "REVIEW"),
                        "final_score": res.get("final_score"),
                        "final_confidence": res.get("final_confidence"),
                        "outcome_status": r["outcome_status"] or "PENDING_VALIDATION",
                        "outcome_notes": r["outcome_notes"] or "",
                        "outcome_updated_at": r["outcome_updated_at"],
                        "created_at": r["created_at"],
                    })
                except Exception:
                    continue
            return summaries
    except Exception as exc:
        logger.error(f"Failed to list evaluations: {exc}")
        return []
