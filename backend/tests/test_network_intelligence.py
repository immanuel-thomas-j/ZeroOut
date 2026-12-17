"""Tests for Network Intelligence Engine: cascading shortage rejection, multi-objective ranking & counterfactuals."""

from datetime import date, timedelta
from app.engines.network_intelligence import compute_network_interventions
from app.schemas.domain import StockoutPrediction


def test_network_intelligence_rejects_surge_vulnerable_donor_and_selects_safe_donor():
    today = date(2026, 12, 1)
    facilities = {
        "hosp_a": {"id": "hosp_a", "name": "Hospital A", "latitude": 12.97, "longitude": 77.59},
        "hosp_b": {"id": "hosp_b", "name": "Hospital B (Volatile)", "latitude": 12.98, "longitude": 77.60},
        "hosp_d": {"id": "hosp_d", "name": "Hospital D (Safe Hub)", "latitude": 13.05, "longitude": 77.65},
    }
    medicines = {"m1": {"id": "m1", "name": "Amoxicillin 500mg", "sku_code": "MED-001", "unit_cost_usd": 0.5, "default_supplier_id": "s1"}}
    suppliers = {"s1": {"id": "s1", "name": "Apex Bio", "lead_time_days": 7}}

    predictions = [
        # Hospital A: Critical shortage (5 units)
        StockoutPrediction(
            facility_id="hosp_a",
            facility_name="Hospital A",
            medicine_id="m1",
            medicine_name="Amoxicillin 500mg",
            sku_code="MED-001",
            usable_stock=5,
            reserved_stock=0,
            safety_stock=40,
            forecast_daily_demand=10.0,
            demand_std_dev=2.0,
            demand_cv=0.2,
            supplier_lead_time_days=7,
            reorder_point=110.0,
            days_of_stock=0.5,
            predicted_stockout_date=today,
            risk_level="CRITICAL",
            explanation="",
        ),
        # Hospital B: 100 units, but high demand + surge volatility (8/day + 1.65*4 = 14.6/day -> 10d = 146 + 40 safety = 186 needed)
        StockoutPrediction(
            facility_id="hosp_b",
            facility_name="Hospital B (Volatile)",
            medicine_id="m1",
            medicine_name="Amoxicillin 500mg",
            sku_code="MED-001",
            usable_stock=100,
            reserved_stock=0,
            safety_stock=40,
            forecast_daily_demand=8.0,
            demand_std_dev=4.0,
            demand_cv=0.5,
            supplier_lead_time_days=7,
            reorder_point=96.0,
            days_of_stock=12.5,
            predicted_stockout_date=today + timedelta(days=12),
            risk_level="LOW",
            explanation="",
        ),
        # Hospital D: 450 units, low demand (5/day, std 0.5) -> safe donor
        StockoutPrediction(
            facility_id="hosp_d",
            facility_name="Hospital D (Safe Hub)",
            medicine_id="m1",
            medicine_name="Amoxicillin 500mg",
            sku_code="MED-001",
            usable_stock=450,
            reserved_stock=0,
            safety_stock=50,
            forecast_daily_demand=5.0,
            demand_std_dev=0.5,
            demand_cv=0.1,
            supplier_lead_time_days=7,
            reorder_point=85.0,
            days_of_stock=90.0,
            predicted_stockout_date=today + timedelta(days=90),
            risk_level="LOW",
            explanation="",
        ),
    ]

    batches = [
        {
            "id": "b-hosp-b",
            "batch_number": "B-VOL",
            "facility_id": "hosp_b",
            "medicine_id": "m1",
            "expiry_date": (today + timedelta(days=90)).isoformat(),
            "quantity_on_hand": 100,
            "reserved_quantity": 0,
            "status": "ACTIVE",
        },
        {
            "id": "b-hosp-d",
            "batch_number": "B-SAFE",
            "facility_id": "hosp_d",
            "medicine_id": "m1",
            "expiry_date": (today + timedelta(days=90)).isoformat(),
            "quantity_on_hand": 450,
            "reserved_quantity": 0,
            "status": "ACTIVE",
        },
    ]

    res = compute_network_interventions(
        predictions=predictions,
        expiry_items=[],
        batches=batches,
        facilities_by_id=facilities,
        medicines_by_id=medicines,
        suppliers_by_id=suppliers,
        reference_date=today,
    )

    assert res["summary"]["ranked_interventions_count"] == 1
    iv = res["interventions"][0]
    # Must select Hospital D, rejecting Hospital B due to cascading surge risk
    assert iv["source_facility_id"] == "hosp_d"
    assert iv["destination_facility_id"] == "hosp_a"
    rejected_names = [r["facility_name"] for r in iv["explainability"]["rejected_alternatives"]]
    assert "Hospital B (Volatile)" in rejected_names
    assert iv["counterfactuals"]["procure_only"]["stockout_gap_days"] > 0
    assert iv["counterfactuals"]["redistribute"]["procurement_cost_usd"] == 0.0
