"""Integration tests for FastAPI v1 routers using an isolated in-memory supply chain snapshot."""

from datetime import date, timedelta
from typing import Any, Dict

from fastapi.testclient import TestClient
import pytest

from app.core.security import CurrentUser, get_current_user
from app.main import app


def _sample_snapshot() -> Dict[str, Any]:
    fac_1 = {
        "id": "fac-1",
        "name": "Central Depot",
        "code": "FAC-DEPOT-01",
        "facility_type": "DEPOT",
        "district": "North",
        "latitude": 12.97,
        "longitude": 77.59,
        "is_simulated_coords": True,
    }
    fac_2 = {
        "id": "fac-2",
        "name": "Rural Clinic",
        "code": "FAC-PHC-02",
        "facility_type": "PHC",
        "district": "South",
        "latitude": 13.05,
        "longitude": 77.65,
        "is_simulated_coords": True,
    }
    med_1 = {
        "id": "med-1",
        "name": "Amoxicillin 500mg",
        "sku_code": "MED-001",
        "unit_cost_usd": 1.25,
        "default_supplier_id": "sup-1",
        "storage_condition": "AMBIENT",
    }
    med_2 = {
        "id": "med-2",
        "name": "Insulin Glargine",
        "sku_code": "MED-005",
        "unit_cost_usd": 14.0,
        "default_supplier_id": "sup-1",
        "is_cold_chain": True,
        "requires_cold_chain": True,
    }
    sup_1 = {"id": "sup-1", "name": "MedCore Pharma", "lead_time_days": 5}
    mfg_past = (date.today() - timedelta(days=90)).isoformat()
    exp_soon = (date.today() + timedelta(days=45)).isoformat()
    exp_later = (date.today() + timedelta(days=240)).isoformat()

    return {
        "facilities": [fac_1, fac_2],
        "facilities_by_id": {"fac-1": fac_1, "fac-2": fac_2},
        "medicines": [med_1, med_2],
        "medicines_by_id": {"med-1": med_1, "med-2": med_2},
        "suppliers": [sup_1],
        "suppliers_by_id": {"sup-1": sup_1},
        "inventory_rows": [
            {"facility_id": "fac-1", "medicine_id": "med-1", "safety_stock": 100},
            {"facility_id": "fac-2", "medicine_id": "med-1", "safety_stock": 80},
            {"facility_id": "fac-1", "medicine_id": "med-2", "safety_stock": 30},
        ],
        "batches": [
            {
                "id": "b-1",
                "facility_id": "fac-1",
                "medicine_id": "med-1",
                "batch_number": "AMX-01",
                "manufactured_date": mfg_past,
                "expiry_date": exp_soon,
                "quantity_on_hand": 1200,
                "reserved_quantity": 0,
                "unit_cost_usd": 1.25,
                "status": "ACTIVE",
            },
            {
                "id": "b-2",
                "facility_id": "fac-2",
                "medicine_id": "med-1",
                "batch_number": "AMX-02",
                "manufactured_date": mfg_past,
                "expiry_date": exp_later,
                "quantity_on_hand": 20,
                "reserved_quantity": 0,
                "unit_cost_usd": 1.25,
                "status": "ACTIVE",
            },
            {
                "id": "b-3",
                "facility_id": "fac-1",
                "medicine_id": "med-2",
                "batch_number": "INS-01",
                "manufactured_date": mfg_past,
                "expiry_date": exp_later,
                "quantity_on_hand": 150,
                "reserved_quantity": 0,
                "unit_cost_usd": 14.0,
                "status": "ACTIVE",
            },
        ],
        "usable_by_pair": {
            ("fac-1", "med-1"): 1200,
            ("fac-2", "med-1"): 20,
            ("fac-1", "med-2"): 150,
        },
        "reserved_by_pair": {},
        "consumption_by_pair": {
            ("fac-1", "med-1"): [(date.today() - timedelta(days=i), 10) for i in range(30)],
            ("fac-2", "med-1"): [(date.today() - timedelta(days=i), 25) for i in range(30)],
            ("fac-1", "med-2"): [(date.today() - timedelta(days=i), 4) for i in range(30)],
        },
        "transfers": [],
        "alerts": [],
        "open_po_qty_by_pair": {},
        "pending_transfer_in_by_pair": {},
    }


@pytest.fixture()
def authed_client(monkeypatch):
    coord = CurrentUser(
        user_id="coord-1",
        email="coord@zeroout.org",
        role="regional_coordinator",
        facility_id=None,
    )
    app.dependency_overrides[get_current_user] = lambda: coord
    snap = _sample_snapshot()

    for mod_path in (
        "app.api.routers.intelligence",
        "app.api.routers.transfers",
        "app.api.routers.procurement",
        "app.api.routers.simulations",
    ):
        monkeypatch.setattr(f"{mod_path}.require_supabase_admin", lambda: object())
        monkeypatch.setattr(f"{mod_path}.load_supply_chain_snapshot", lambda _c: snap)

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_me_and_command_centre_endpoints(authed_client: TestClient):
    me = authed_client.get("/api/v1/me")
    assert me.status_code == 200
    assert me.json()["role"] == "regional_coordinator"

    cc = authed_client.get("/api/v1/command-centre")
    assert cc.status_code == 200
    body = cc.json()
    assert body["kpis"]["connected_facilities"] == 2
    assert len(body["facility_comparison"]) == 2


def test_predictions_expiry_redistribution_and_procurement_endpoints(authed_client: TestClient):
    preds = authed_client.get("/api/v1/predictions")
    assert preds.status_code == 200
    assert len(preds.json()) == 3

    expiry = authed_client.get("/api/v1/expiry-intelligence?near_expiry_days=90")
    assert expiry.status_code == 200
    assert len(expiry.json()) == 3

    proposals = authed_client.get("/api/v1/redistribution/proposals")
    assert proposals.status_code == 200
    assert isinstance(proposals.json(), list)

    plan = authed_client.get("/api/v1/procurement/plan")
    assert plan.status_code == 200
    assert isinstance(plan.json(), list)


def test_simulator_and_cold_chain_status_endpoints(authed_client: TestClient):
    sim = authed_client.post(
        "/api/v1/simulator/run",
        json={"demand_multiplier": 1.5, "stock_adjustment_pct": -10},
    )
    assert sim.status_code == 200
    assert sim.json()["is_simulated"] is True

    cold = authed_client.get("/api/v1/cold-chain/status")
    assert cold.status_code == 200
    assert cold.json()["cold_chain_medicines_count"] == 1
