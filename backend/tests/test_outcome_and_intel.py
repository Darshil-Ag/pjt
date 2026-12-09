import pytest
import asyncio
from pathlib import Path
import hitl_store
from market_intel import fetch_market_intel, _serpapi_search


def test_sqlite_outcome_tracking():
    # 1. Initialize DB and confirm migration
    hitl_store.init_db()
    
    test_id = "test-outcome-lifecycle-001"
    sample_result = {
        "evaluation_id": test_id,
        "startup_pitch": "Building an autonomous logistics drone network for Gujarat rural healthcare delivery.",
        "decision": "INVEST",
        "final_score": 84.5,
        "final_confidence": 0.88,
        "final_score_uncertainty": 3.2,
        "digital_twin": {
            "company_name": "DroneCare Gujarat",
            "domain": "Logistics & Healthcare",
        },
        "conflict_index": 18.4,
        "hitl_triggered": False,
        "red_team_flag": False,
        "variance_history": [24.1, 18.4],
        "agent_scores": {"Technology": 88.0, "Operations": 82.0},
        "agent_claims": {},
        "agent_weights": {},
        "agent_confidences": {},
        "agent_citations": {},
        "retrieved_cases": [],
        "retrieved_case_ids": [],
        "version_info": {},
    }

    # 2. Save evaluation result
    hitl_store.save_evaluation_result(test_id, sample_result)

    # 3. Load and verify default outcome status
    loaded = hitl_store.load_evaluation_result(test_id)
    assert loaded is not None
    assert loaded["outcome_status"] == "PENDING_VALIDATION"
    assert loaded["final_score"] == 84.5

    # 4. Update outcome status (founder raised seed round)
    success = hitl_store.update_evaluation_outcome(
        test_id,
        outcome_status="SEED_FUNDED",
        outcome_notes="Raised ₹5 Cr ($600K) from Gujarat Venture Finance Limited"
    )
    assert success is True

    # 5. Verify updated outcome
    updated = hitl_store.load_evaluation_result(test_id)
    assert updated["outcome_status"] == "SEED_FUNDED"
    assert "Gujarat Venture Finance" in updated["outcome_notes"]

    # 6. Verify listing
    all_evals = hitl_store.list_all_evaluations(limit=20)
    found = [e for e in all_evals if e["evaluation_id"] == test_id]
    assert len(found) == 1
    assert found[0]["outcome_status"] == "SEED_FUNDED"

    # Cleanup test row
    with hitl_store._get_conn() as conn:
        conn.execute("DELETE FROM evaluations WHERE evaluation_id = ?", (test_id,))
        conn.commit()


@pytest.mark.asyncio
async def test_market_intel_fallback():
    # If bad / dummy SERPAPI key is provided, should not crash, should return a clean dictionary
    res = await fetch_market_intel(
        industry="fintech payments",
        business_model="B2B SaaS",
        target_market="India",
        eval_id="test-intel",
    )
    assert isinstance(res, dict)
    assert "funding_signals" in res
    assert "competitor_signals" in res
    assert "market_signals" in res
    assert res["source"] in ("serpapi", "duckduckgo", "none")
