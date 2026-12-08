"""Tests for FEFO expiry analysis and contextual wastage calculations."""

from datetime import date, timedelta
from app.engines.expiry import analyze_facility_medicine_batches


def test_fefo_ranking_and_contextual_wastage():
    today = date(2026, 12, 1)
    batches = [
        {
            "id": "b-later",
            "batch_number": "BATCH-LATE",
            "facility_id": "f1",
            "medicine_id": "m1",
            "manufactured_date": (today - timedelta(days=100)).isoformat(),
            "expiry_date": (today + timedelta(days=120)).isoformat(),
            "quantity_on_hand": 500,
            "reserved_quantity": 0,
            "unit_cost_usd": 2.0,
            "status": "ACTIVE",
        },
        {
            "id": "b-soon",
            "batch_number": "BATCH-SOON",
            "facility_id": "f1",
            "medicine_id": "m1",
            "manufactured_date": (today - timedelta(days=300)).isoformat(),
            "expiry_date": (today + timedelta(days=20)).isoformat(),
            "quantity_on_hand": 300,
            "reserved_quantity": 0,
            "unit_cost_usd": 2.0,
            "status": "ACTIVE",
        },
    ]

    items = analyze_facility_medicine_batches(
        batches=batches,
        facility_names={"f1": "Rural CHC"},
        medicine_info={"m1": {"name": "Ceftriaxone 1g", "sku_code": "MED-010", "unit_cost_usd": 2.0}},
        forecast_by_pair={("f1", "m1"): 10.0},
        reference_date=today,
    )

    assert len(items) == 2
    # Soonest expiry must be FEFO rank 1
    soon_item = items[0]
    assert soon_item.batch_id == "b-soon"
    assert soon_item.fefo_rank == 1
    # 10 units/day * 20 days = 200 consumed before expiry; 100 units at risk of wastage
    assert soon_item.expected_consumption_before_expiry == 200.0
    assert soon_item.potential_wastage_units == 100
    assert soon_item.potential_wastage_value_usd == 200.0
    assert soon_item.redistributable_units == 100
    assert soon_item.expiry_status == "CRITICAL_EXPIRY"
