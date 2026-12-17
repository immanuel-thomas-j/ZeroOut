"""Unit tests for the defensible sustainability intelligence engine."""

from datetime import date, timedelta

from app.engines.sustainability import compute_sustainability_metrics
from app.schemas.domain import (
    ExpiryAnalysisItem,
    ProcurementRecommendation,
    RedistributionProposalItem,
    StockoutPrediction,
)


def test_sustainability_metrics_caps_expiry_avoided_and_computes_savings():
    today = date.today()
    facilities = [
        {
            "id": "fac-1",
            "name": "Donor Depot",
            "code": "DEP-01",
            "district": "North",
            "is_simulated_coords": True,
        },
        {
            "id": "fac-2",
            "name": "Rural Clinic",
            "code": "PHC-02",
            "district": "South",
            "is_simulated_coords": True,
        },
    ]
    medicines_by_id = {"med-1": {"id": "med-1", "name": "Insulin", "unit_cost_usd": 10.0}}

    predictions = [
        StockoutPrediction(
            facility_id="fac-2",
            facility_name="Rural Clinic",
            medicine_id="med-1",
            medicine_name="Insulin",
            sku_code="MED-001",
            usable_stock=10,
            reserved_stock=0,
            safety_stock=15,
            forecast_daily_demand=5.0,
            demand_std_dev=1.0,
            demand_cv=0.2,
            supplier_lead_time_days=5,
            reorder_point=30.0,
            days_of_stock=2.0,
            predicted_stockout_date=today + timedelta(days=2),
            risk_level="CRITICAL",
            explanation="Critical low stock",
        )
    ]

    expiry_items = [
        ExpiryAnalysisItem(
            batch_id="batch-1",
            batch_number="B-01",
            facility_id="fac-1",
            facility_name="Donor Depot",
            medicine_id="med-1",
            medicine_name="Insulin",
            sku_code="MED-001",
            quantity_on_hand=100,
            reserved_quantity=0,
            usable_quantity=100,
            unit_cost_usd=10.0,
            manufactured_date=today - timedelta(days=180),
            expiry_date=today + timedelta(days=30),
            days_until_expiry=30,
            fefo_rank=1,
            forecast_daily_demand=1.0,
            expected_consumption_before_expiry=30.0,
            potential_wastage_units=40,
            potential_wastage_value_usd=400.0,
            redistributable_units=40,
            expiry_status="CRITICAL_EXPIRY",
        )
    ]

    # Proposed 60 units, but batch only has 40 potential_wastage_units -> should cap at 40!
    proposals = [
        RedistributionProposalItem(
            proposal_key="fac-1->fac-2:med-1",
            source_facility_id="fac-1",
            source_facility_name="Donor Depot",
            destination_facility_id="fac-2",
            destination_facility_name="Rural Clinic",
            medicine_id="med-1",
            medicine_name="Insulin",
            sku_code="MED-001",
            batch_id="batch-1",
            batch_number="B-01",
            batch_expiry_date=today + timedelta(days=30),
            quantity=60,
            donor_usable_before=100,
            donor_usable_after=40,
            donor_safety_stock=20,
            recipient_days_before=2.0,
            recipient_days_after=14.0,
            distance_km=20.0,
            estimated_transit_hours=0.5,
            priority="CRITICAL",
            score=95.0,
            justification="Rescue expiring stock",
        )
    ]

    procurement = [
        ProcurementRecommendation(
            facility_id="fac-2",
            facility_name="Rural Clinic",
            medicine_id="med-1",
            medicine_name="Insulin",
            sku_code="MED-001",
            supplier_id="sup-1",
            supplier_name="MedSupply",
            supplier_lead_time_days=5,
            usable_stock=10,
            open_po_quantity=0,
            pending_incoming_transfer_qty=0,
            feasible_redistribution_qty=60,
            forecast_daily_demand=5.0,
            safety_stock=15,
            reorder_point=30.0,
            target_stock_level=150,
            recommended_order_qty=80,
            unit_cost_usd=10.0,
            estimated_cost_usd=800.0,
            recommended_order_date=today,
            avoided_purchase_qty=60,
            rationale="Netted by redistribution",
        )
    ]

    result = compute_sustainability_metrics(
        facilities=facilities,
        medicines_by_id=medicines_by_id,
        predictions=predictions,
        expiry_items=expiry_items,
        proposals=proposals,
        procurement=procurement,
        transfers=[{"status": "COMPLETED"}, {"status": "PROPOSED"}],
    )

    s = result["summary"]
    assert s["expiry_waste_units_avoided"] == 40
    assert s["expiry_waste_value_avoided_usd"] == 400.0
    assert s["expiry_waste_reduction_pct"] == 100.0
    assert s["critical_stockouts_total"] == 1
    assert s["critical_stockouts_mitigated"] == 1
    assert s["stockout_risk_reduction_pct"] == 100.0
    assert s["recommended_redistribution_units"] == 60
    assert s["procurement_savings_usd"] == 600.0
    assert s["net_procurement_cost_usd"] == 800.0
    assert s["gross_procurement_cost_usd"] == 1400.0
    assert s["completed_transfers_count"] == 1
    assert s["active_transfers_count"] == 1
    assert result["transparency"]["is_simulated_data"] is True
