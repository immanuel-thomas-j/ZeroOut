"""Tests for demand forecasting, stockout prediction, and edge cases."""

from datetime import date, timedelta
from app.engines.forecasting import (
    build_stockout_prediction,
    compute_demand_forecast,
)


def test_forecast_zero_and_missing_consumption():
    assert compute_demand_forecast([]) == (0.0, 0.0, 0.0)
    assert compute_demand_forecast([0, 0, 0, 0]) == (0.0, 0.0, 0.0)

    pred = build_stockout_prediction(
        facility_id="f1",
        facility_name="Central PHC",
        medicine_id="m1",
        medicine_name="Amoxicillin 500mg",
        sku_code="MED-001",
        usable_stock=150,
        reserved_stock=0,
        configured_safety_stock=100,
        supplier_lead_time_days=7,
        consumption_history=[],
        reference_date=date(2026, 12, 1),
    )
    assert pred.forecast_daily_demand == 0.0
    assert pred.days_of_stock is None
    assert pred.predicted_stockout_date is None
    assert pred.risk_level == "LOW"


def test_stockout_prediction_and_rop_math():
    start = date(2026, 11, 1)
    history = [(start + timedelta(days=i), 20) for i in range(30)]

    pred = build_stockout_prediction(
        facility_id="f1",
        facility_name="District Hospital North",
        medicine_id="m1",
        medicine_name="ORS Sachets",
        sku_code="MED-002",
        usable_stock=50,
        reserved_stock=10,
        configured_safety_stock=100,
        supplier_lead_time_days=5,
        consumption_history=history,
        reference_date=date(2026, 12, 1),
    )
    assert pred.forecast_daily_demand == 20.0
    assert pred.days_of_stock == 2.5
    assert pred.predicted_stockout_date == date(2026, 12, 3)
    assert pred.reorder_point == 200.0  # (20 * 5) + 100
    assert pred.risk_level == "CRITICAL"
    assert len(pred.projected_series) == 14
