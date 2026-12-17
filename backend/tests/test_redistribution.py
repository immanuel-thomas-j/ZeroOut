"""Tests for constraint-based redistribution optimization and donor safety-stock invariants."""

from datetime import date, timedelta
from app.engines.redistribution import optimize_redistribution
from app.schemas.domain import StockoutPrediction


def test_redistribution_respects_donor_safety_stock_and_expiry():
    today = date(2026, 12, 1)
    facilities = {
        "donor": {"id": "donor", "name": "Regional Depot", "latitude": 12.9716, "longitude": 77.5946},
        "rec": {"id": "rec", "name": "Remote PHC", "latitude": 13.0827, "longitude": 77.5877},
    }

    predictions = [
        StockoutPrediction(
            facility_id="donor",
            facility_name="Regional Depot",
            medicine_id="m1",
            medicine_name="Insulin Glargine",
            sku_code="MED-005",
            usable_stock=500,
            reserved_stock=0,
            safety_stock=200,
            forecast_daily_demand=10.0,
            demand_std_dev=1.0,
            demand_cv=0.1,
            supplier_lead_time_days=5,
            reorder_point=250.0,
            days_of_stock=50.0,
            predicted_stockout_date=today + timedelta(days=50),
            risk_level="LOW",
            explanation="",
        ),
        StockoutPrediction(
            facility_id="rec",
            facility_name="Remote PHC",
            medicine_id="m1",
            medicine_name="Insulin Glargine",
            sku_code="MED-005",
            usable_stock=20,
            reserved_stock=0,
            safety_stock=100,
            forecast_daily_demand=15.0,
            demand_std_dev=2.0,
            demand_cv=0.13,
            supplier_lead_time_days=7,
            reorder_point=205.0,
            days_of_stock=1.3,
            predicted_stockout_date=today + timedelta(days=1),
            risk_level="CRITICAL",
            explanation="",
        ),
    ]

    batches = [
        {
            "id": "b-too-short",
            "batch_number": "B-EXP-5D",
            "facility_id": "donor",
            "medicine_id": "m1",
            "expiry_date": (today + timedelta(days=5)).isoformat(),
            "quantity_on_hand": 200,
            "reserved_quantity": 0,
            "status": "ACTIVE",
        },
        {
            "id": "b-valid",
            "batch_number": "B-OK-60D",
            "facility_id": "donor",
            "medicine_id": "m1",
            "expiry_date": (today + timedelta(days=60)).isoformat(),
            "quantity_on_hand": 300,
            "reserved_quantity": 0,
            "status": "ACTIVE",
        },
    ]

    proposals = optimize_redistribution(
        predictions=predictions,
        batches=batches,
        facilities_by_id=facilities,
        reference_date=today,
    )

    assert len(proposals) == 1
    p = proposals[0]
    # Must pick valid batch, skipping b-too-short
    assert p.batch_id == "b-valid"
    # Donor usable 500 - (safety 200 + 7d*10=70) = 230 max transferable
    assert p.quantity == 230
    assert p.donor_usable_after == 270
    assert p.donor_usable_after >= p.donor_safety_stock
