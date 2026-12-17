"""Tests for Phase 2-5 supply-chain upgrades: PO partial receiving, reconciliation, recall, and logger import."""

import base64
from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.api.routers import inventory as inventory_router
from app.api.routers import procurement as procurement_router
from app.api.routers import simulations as simulations_router
from app.core.security import CurrentUser, get_current_user
from app.engines.cold_chain import parse_temperature_logger_file
from app.engines.reconciliation import reconcile_batches_against_movements
from app.engines.redistribution import optimize_redistribution
from app.main import app
from app.schemas.domain import StockoutPrediction

client = TestClient(app)


def test_partial_po_receiving_and_over_delivery_discrepancy(monkeypatch):
    rpc_calls = []

    class _FakeTable:
        def select(self, *_a, **_kw):
            return self

        def eq(self, *_a, **_kw):
            return self

        def limit(self, *_a, **_kw):
            return self

        def execute(self):
            return type("R", (), {"data": [{"id": "po-1", "facility_id": "fac-1"}]})()

    class _FakeRpc:
        def __init__(self, fn_name, params):
            self.fn_name = fn_name
            self.params = params

        def execute(self):
            if self.params["p_quantity_received"] > 100 and not self.params.get("p_discrepancy_notes"):
                raise ValueError("Received exceeds remaining PO quantity")
            return type(
                "R",
                (),
                {
                    "data": {
                        "po_id": "po-1",
                        "status": "PARTIALLY_RECEIVED",
                        "quantity_ordered": 100,
                        "quantity_received": self.params["p_quantity_received"],
                        "remaining_qty": 100 - self.params["p_quantity_received"],
                        "idempotent_replay": False,
                    }
                },
            )()

    class _FakeClient:
        def table(self, _name):
            return _FakeTable()

        def rpc(self, fn_name, params):
            rpc_calls.append((fn_name, params))
            return _FakeRpc(fn_name, params)

    monkeypatch.setattr(procurement_router, "require_supabase_admin", lambda: _FakeClient())

    fm = CurrentUser(user_id="u1", email="m@z.demo", role="facility_manager", facility_id="fac-1")
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        # Partial receipt of 40/100 via atomic RPC
        r1 = client.post(
            "/api/v1/purchase-orders/po-1/receive",
            json={
                "quantity_received": 40,
                "batch_number": "PO-B1",
                "manufactured_date": "2026-01-01",
                "expiry_date": "2027-12-31",
                "bin_location": "RACK-A1",
                "idempotency_key": "idem-1",
            },
        )
        assert r1.status_code == 200
        assert r1.json()["status"] == "PARTIALLY_RECEIVED"
        assert r1.json()["remaining_qty"] == 60
        assert rpc_calls[0][0] == "receive_purchase_order_atomic"
        assert rpc_calls[0][1]["p_idempotency_key"] == "idem-1"

        # Over-delivery without discrepancy_notes rejected by RPC -> 400
        r_over = client.post(
            "/api/v1/purchase-orders/po-1/receive",
            json={
                "quantity_received": 120,
                "batch_number": "PO-B2",
                "manufactured_date": "2026-01-01",
                "expiry_date": "2027-12-31",
            },
        )
        assert r_over.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_movement_reconciliation_detects_discrepancy_without_mutation():
    batches = [
        {"id": "b1", "batch_number": "B-OK", "facility_id": "f1", "medicine_id": "m1", "quantity_on_hand": 50, "initial_quantity": 50, "status": "ACTIVE"},
        {"id": "b2", "batch_number": "B-DIFF", "facility_id": "f1", "medicine_id": "m1", "quantity_on_hand": 80, "initial_quantity": 100, "status": "ACTIVE"},
        {"id": "b3", "batch_number": "B-NONE", "facility_id": "f1", "medicine_id": "m1", "quantity_on_hand": 30, "initial_quantity": 30, "status": "ACTIVE"},
    ]
    movements = [
        {"batch_id": "b1", "quantity_delta": 100},
        {"batch_id": "b1", "quantity_delta": -50},
        {"batch_id": "b2", "quantity_delta": 100},
    ]
    res = reconcile_batches_against_movements(
        batches=batches,
        movements=movements,
        facilities_by_id={"f1": {"name": "PHC 1"}},
        medicines_by_id={"m1": {"name": "Amoxicillin"}},
    )
    assert res["summary"]["matched_count"] == 1
    assert res["summary"]["discrepancy_count"] == 1
    assert res["summary"]["untracked_count"] == 1
    assert res["items"][0]["batch_id"] == "b2"
    assert res["items"][0]["discrepancy_delta"] == -20


def test_fefo_and_redistribution_exclude_recalled_and_quarantined_batches():
    today = date.today()
    preds = [
        StockoutPrediction(
            facility_id="f-donor",
            facility_name="Donor",
            medicine_id="m1",
            medicine_name="Insulin",
            sku_code="MED-005",
            usable_stock=500,
            reserved_stock=0,
            safety_stock=50,
            forecast_daily_demand=5.0,
            demand_std_dev=1.0,
            demand_cv=0.2,
            supplier_lead_time_days=5,
            reorder_point=75.0,
            days_of_stock=100.0,
            predicted_stockout_date=today + timedelta(days=100),
            risk_level="OVERSTOCK",
            explanation="Surplus",
        ),
        StockoutPrediction(
            facility_id="f-rec",
            facility_name="Clinic",
            medicine_id="m1",
            medicine_name="Insulin",
            sku_code="MED-005",
            usable_stock=5,
            reserved_stock=0,
            safety_stock=20,
            forecast_daily_demand=5.0,
            demand_std_dev=1.0,
            demand_cv=0.2,
            supplier_lead_time_days=5,
            reorder_point=45.0,
            days_of_stock=1.0,
            predicted_stockout_date=today + timedelta(days=1),
            risk_level="CRITICAL",
            explanation="Critical",
        ),
    ]
    batches = [
        {"id": "b-recalled", "facility_id": "f-donor", "medicine_id": "m1", "batch_number": "B-REC", "expiry_date": today + timedelta(days=60), "quantity_on_hand": 300, "reserved_quantity": 0, "status": "RECALLED"},
        {"id": "b-quar", "facility_id": "f-donor", "medicine_id": "m1", "batch_number": "B-Q", "expiry_date": today + timedelta(days=60), "quantity_on_hand": 300, "reserved_quantity": 0, "status": "QUARANTINED"},
    ]
    facs = {
        "f-donor": {"id": "f-donor", "name": "Donor", "latitude": 12.9, "longitude": 77.5},
        "f-rec": {"id": "f-rec", "name": "Clinic", "latitude": 13.1, "longitude": 77.7},
    }
    proposals = optimize_redistribution(predictions=preds, batches=batches, facilities_by_id=facs)
    assert proposals == []


def test_cold_chain_logger_csv_import_detects_excursion():
    csv_log = "\n".join(
        [
            "timestamp,temperature_c",
            "2026-12-18T08:00:00Z,4.2",
            "2026-12-18T08:15:00Z,10.8",
            "2026-12-18T08:30:00Z,5.1",
        ]
    )
    b64 = base64.b64encode(csv_log.encode("utf-8")).decode("ascii")
    res = parse_temperature_logger_file(
        filename="berlinger_fridge_01.csv",
        file_content_base64=b64,
        facility_id="f1",
        facility_name="Depot",
        sensor_id="BERL-01",
        batches=[{"id": "b1", "facility_id": "f1", "medicine_id": "m1", "batch_number": "INS-1", "quantity_on_hand": 50, "expiry_date": "2027-05-01", "status": "ACTIVE"}],
        medicines_by_id={"m1": {"id": "m1", "name": "Insulin", "requires_cold_chain": True}},
        facilities_by_id={"f1": {"id": "f1", "name": "Depot", "latitude": 12.9, "longitude": 77.5}},
    )
    assert res["is_excursion"] is True
    assert res["excursion_type"] == "HEAT_EXCURSION"
    assert res["readings_count"] == 3
    assert res["excursion_readings_count"] == 1
    assert len(res["quarantined_batches"]) == 1


def test_recall_batch_enforces_facility_rbac(monkeypatch):
    class _FakeTable:
        def select(self, *_a, **_kw):
            return self

        def eq(self, *_a, **_kw):
            return self

        def limit(self, *_a, **_kw):
            return self

        def execute(self):
            return type("R", (), {"data": [{"id": "b1", "facility_id": "fac-2", "batch_number": "B1", "status": "ACTIVE"}]})()

    class _FakeClient:
        def table(self, _name):
            return _FakeTable()

    monkeypatch.setattr(inventory_router, "require_supabase_admin", lambda: _FakeClient())
    fm = CurrentUser(user_id="u1", email="m@z.demo", role="facility_manager", facility_id="fac-1")
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        resp = client.post("/api/v1/inventory/batches/b1/recall", json={"reason": "Damaged seal"})
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()
