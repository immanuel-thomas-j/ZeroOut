"""Defensible sustainability intelligence engine grounded in inventory, expiry, and transfer data."""

from typing import Any, Dict, List

from app.schemas.domain import (
    ExpiryAnalysisItem,
    ProcurementRecommendation,
    RedistributionProposalItem,
    StockoutPrediction,
)


def compute_sustainability_metrics(
    facilities: List[Dict[str, Any]],
    medicines_by_id: Dict[str, Dict[str, Any]],
    predictions: List[StockoutPrediction],
    expiry_items: List[ExpiryAnalysisItem],
    proposals: List[RedistributionProposalItem],
    procurement: List[ProcurementRecommendation],
    transfers: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Compute projected expiry waste avoided, stockout risk reduction, and procurement savings."""
    expiry_by_batch: Dict[str, ExpiryAnalysisItem] = {e.batch_id: e for e in expiry_items}

    total_at_risk_units = sum(e.potential_wastage_units for e in expiry_items)
    total_at_risk_value = round(sum(e.potential_wastage_value_usd for e in expiry_items), 2)

    # Cap avoided expiry waste per batch at that batch's actual potential_wastage_units
    proposed_by_batch: Dict[str, int] = {}
    for prop in proposals:
        proposed_by_batch[prop.batch_id] = proposed_by_batch.get(prop.batch_id, 0) + prop.quantity

    expiry_avoided_units_by_facility: Dict[str, int] = {}
    expiry_avoided_value_by_facility: Dict[str, float] = {}
    total_expiry_avoided_units = 0
    total_expiry_avoided_value = 0.0

    for batch_id, prop_qty in proposed_by_batch.items():
        exp = expiry_by_batch.get(batch_id)
        if not exp or exp.potential_wastage_units <= 0:
            continue
        avoided_units = min(prop_qty, exp.potential_wastage_units)
        avoided_value = avoided_units * exp.unit_cost_usd
        total_expiry_avoided_units += avoided_units
        total_expiry_avoided_value += avoided_value
        expiry_avoided_units_by_facility[exp.facility_id] = (
            expiry_avoided_units_by_facility.get(exp.facility_id, 0) + avoided_units
        )
        expiry_avoided_value_by_facility[exp.facility_id] = (
            expiry_avoided_value_by_facility.get(exp.facility_id, 0.0) + avoided_value
        )

    expiry_waste_reduction_pct = (
        round((total_expiry_avoided_units / total_at_risk_units) * 100.0, 1)
        if total_at_risk_units > 0
        else 0.0
    )

    # Stockout risk reduction across CRITICAL and HIGH risk pairs
    incoming_qty_by_pair: Dict[tuple[str, str], int] = {}
    donated_by_facility: Dict[str, int] = {}
    received_by_facility: Dict[str, int] = {}
    recommended_redist_units = 0
    recommended_redist_value = 0.0

    for prop in proposals:
        pair = (prop.destination_facility_id, prop.medicine_id)
        incoming_qty_by_pair[pair] = incoming_qty_by_pair.get(pair, 0) + prop.quantity
        donated_by_facility[prop.source_facility_id] = (
            donated_by_facility.get(prop.source_facility_id, 0) + prop.quantity
        )
        received_by_facility[prop.destination_facility_id] = (
            received_by_facility.get(prop.destination_facility_id, 0) + prop.quantity
        )
        recommended_redist_units += prop.quantity
        med_cost = float(medicines_by_id.get(prop.medicine_id, {}).get("unit_cost_usd", 1.0))
        recommended_redist_value += prop.quantity * med_cost

    critical_preds = [p for p in predictions if p.risk_level == "CRITICAL"]
    high_preds = [p for p in predictions if p.risk_level == "HIGH"]

    critical_mitigated = sum(
        1
        for p in critical_preds
        if incoming_qty_by_pair.get((p.facility_id, p.medicine_id), 0) > 0
    )
    high_mitigated = sum(
        1
        for p in high_preds
        if incoming_qty_by_pair.get((p.facility_id, p.medicine_id), 0) > 0
    )
    at_risk_total = len(critical_preds) + len(high_preds)
    at_risk_mitigated = critical_mitigated + high_mitigated
    stockout_risk_reduction_pct = (
        round((at_risk_mitigated / at_risk_total) * 100.0, 1) if at_risk_total > 0 else 0.0
    )

    # Procurement savings from redistribution netting (avoided_purchase_qty)
    net_procurement_cost = round(sum(r.estimated_cost_usd for r in procurement), 2)
    avoided_purchase_units = sum(r.avoided_purchase_qty for r in procurement)
    procurement_savings_usd = round(
        sum(r.avoided_purchase_qty * r.unit_cost_usd for r in procurement), 2
    )
    gross_procurement_cost = round(net_procurement_cost + procurement_savings_usd, 2)

    completed_transfers_count = sum(1 for t in transfers if t.get("status") == "COMPLETED")
    active_transfers_count = sum(
        1 for t in transfers if t.get("status") in ("PROPOSED", "APPROVED", "IN_TRANSIT")
    )

    # Facility-level breakdown
    facility_impacts = []
    for fac in facilities:
        fid = str(fac["id"])
        f_expiry = [e for e in expiry_items if e.facility_id == fid]
        f_proc = [r for r in procurement if r.facility_id == fid]
        f_crit_mitigated = sum(
            1
            for p in critical_preds
            if p.facility_id == fid
            and incoming_qty_by_pair.get((p.facility_id, p.medicine_id), 0) > 0
        )
        facility_impacts.append(
            {
                "facility_id": fid,
                "name": fac["name"],
                "code": fac["code"],
                "district": fac.get("district", ""),
                "is_simulated_coords": bool(fac.get("is_simulated_coords", True)),
                "units_donated": donated_by_facility.get(fid, 0),
                "units_received": received_by_facility.get(fid, 0),
                "expiry_waste_units_at_risk": sum(e.potential_wastage_units for e in f_expiry),
                "expiry_waste_value_at_risk_usd": round(
                    sum(e.potential_wastage_value_usd for e in f_expiry), 2
                ),
                "expiry_waste_units_avoided": expiry_avoided_units_by_facility.get(fid, 0),
                "expiry_waste_value_avoided_usd": round(
                    expiry_avoided_value_by_facility.get(fid, 0.0), 2
                ),
                "procurement_savings_usd": round(
                    sum(r.avoided_purchase_qty * r.unit_cost_usd for r in f_proc), 2
                ),
                "critical_skus_mitigated": f_crit_mitigated,
            }
        )

    return {
        "summary": {
            "expiry_waste_units_avoided": total_expiry_avoided_units,
            "expiry_waste_value_avoided_usd": round(total_expiry_avoided_value, 2),
            "total_expiry_waste_units_at_risk": total_at_risk_units,
            "total_expiry_waste_value_at_risk_usd": total_at_risk_value,
            "expiry_waste_reduction_pct": expiry_waste_reduction_pct,
            "critical_stockouts_total": len(critical_preds),
            "critical_stockouts_mitigated": critical_mitigated,
            "high_risk_stockouts_total": len(high_preds),
            "high_risk_stockouts_mitigated": high_mitigated,
            "stockout_risk_reduction_pct": stockout_risk_reduction_pct,
            "recommended_redistribution_units": recommended_redist_units,
            "recommended_redistribution_value_usd": round(recommended_redist_value, 2),
            "completed_transfers_count": completed_transfers_count,
            "active_transfers_count": active_transfers_count,
            "gross_procurement_cost_usd": gross_procurement_cost,
            "net_procurement_cost_usd": net_procurement_cost,
            "procurement_savings_usd": procurement_savings_usd,
            "avoided_purchase_units": avoided_purchase_units,
        },
        "facility_impacts": facility_impacts,
        "transparency": {
            "is_simulated_data": any(
                bool(f.get("is_simulated_coords", True)) for f in facilities
            ),
            "data_basis": "Calculated directly from active database batches, consumption forecasts, FEFO expiry projections, and constraint-checked redistribution proposals.",
            "assumptions": [
                "Expiry waste avoided counts only proposed redistribution units matched to batches with projected pre-expiry surplus (capped at each batch's potential wastage units).",
                "Stockout risk reduction measures CRITICAL and HIGH-risk facility-SKU pairs receiving at least one feasible redistribution proposal.",
                "Procurement savings equal avoided_purchase_qty × unit_cost_usd netted against feasible redistribution before new supplier POs.",
                "Facility coordinates and transit times (40 km/h Haversine estimate) are simulated in the seeded dataset; no unverified CO₂ or real-world clinical savings are claimed.",
            ],
        },
    }
