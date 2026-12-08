"""Tests for intelligent procurement netting and What-If simulation."""

from datetime import date, timedelta
from app.engines.procurement import compute_procurement_plan
from app.engines.simulator import run_what_if_simulation
from app.schemas.domain import RedistributionProposalItem, StockoutPrediction, WhatIfSimulationRequest


def test_procurement_avoids_duplicate_orders_when_redistribution_available():
    today = date(2026, 12, 1)
    pred = StockoutPrediction(
        facility_id="rec",
        facility_name="Remote PHC",
        medicine_id="m1",
        medicine_name="Paracetamol 500mg",
        sku_code="MED-003",
        usable_stock=50,
        reserved_stock=0,
        safety_stock=100,
        forecast_daily_demand=10.0,
        demand_std_dev=1.0,
        demand_cv=0.1,
        supplier_lead_time_days=5,
        reorder_point=150.0,
        days_of_stock=5.0,
        predicted_stockout_date=today + timedelta(days=5),
        risk_level="CRITICAL",
        explanation="",
    )
    prop = RedistributionProposalItem(
        proposal_key="d:r:b",
        source_facility_id="donor",
        source_facility_name="Depot",
        destination_facility_id="rec",
        destination_facility_name="Remote PHC",
        medicine_id="m1",
        medicine_name="Paracetamol 500mg",
        sku_code="MED-003",
        batch_id="b1",
        batch_number="B1",
        batch_expiry_date=today + timedelta(days=90),
        quantity=200,
        donor_usable_before=500,
        donor_usable_after=300,
        donor_safety_stock=100,
        recipient_days_before=5.0,
        recipient_days_after=25.0,
        distance_km=12.0,
        estimated_transit_hours=1.3,
        priority="CRITICAL",
        score=95.0,
        justification="Test",
    )

    plan = compute_procurement_plan(
        predictions=[pred],
        redistribution_proposals=[prop],
        medicines_by_id={"m1": {"unit_cost_usd": 0.5, "default_supplier_id": "s1"}},
        suppliers_by_id={"s1": {"name": "MedSupply", "lead_time_days": 5}},
        open_po_qty_by_pair={("rec", "m1"): 50},
        pending_transfer_in_by_pair={},
        reference_date=today,
    )

    assert len(plan) == 1
    rec = plan[0]
    # Target = 150 + 10*30 = 450; gross pos = 50 + 50 = 100; gross deficit = 350; redistrib = 200 -> net = 150
    assert rec.avoided_purchase_qty == 200
    assert rec.recommended_order_qty == 150
    assert rec.estimated_cost_usd == 75.0


def test_what_if_simulator_does_not_mutate_input():
    today = date(2026, 12, 1)
    batches = [
        {
            "id": "b1",
            "batch_number": "B1",
            "facility_id": "f1",
            "medicine_id": "m1",
            "expiry_date": (today + timedelta(days=90)).isoformat(),
            "quantity_on_hand": 200,
            "reserved_quantity": 0,
            "status": "ACTIVE",
        }
    ]
    res = run_what_if_simulation(
        req=WhatIfSimulationRequest(demand_multiplier=2.0, stock_adjustment_pct=-25.0, lead_time_delta_days=5),
        facilities_by_id={"f1": {"id": "f1", "name": "PHC 1", "latitude": 12.9, "longitude": 77.5}},
        medicines_by_id={"m1": {"id": "m1", "name": "ORS", "sku_code": "M1", "unit_cost_usd": 1.0, "default_supplier_id": "s1"}},
        suppliers_by_id={"s1": {"id": "s1", "name": "Sup", "lead_time_days": 5}},
        inventory_rows=[{"facility_id": "f1", "medicine_id": "m1", "safety_stock": 50}],
        batches=batches,
        consumption_by_pair={("f1", "m1"): [(today - timedelta(days=i), 10) for i in range(1, 15)]},
        open_po_qty_by_pair={},
        pending_transfer_in_by_pair={},
        reference_date=today,
    )
    assert batches[0]["quantity_on_hand"] == 200
    assert res["is_simulated"] is True
    assert res["simulated_summary"]["critical_count"] >= res["baseline_summary"]["critical_count"]
