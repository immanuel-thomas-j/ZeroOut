"""Intelligent procurement planning engine."""

from datetime import date, timedelta
from typing import Dict, List, Optional, Tuple
import math

from app.schemas.domain import (
    ProcurementRecommendation,
    RedistributionProposalItem,
    StockoutPrediction,
)

REPLENISHMENT_CYCLE_DAYS = 30


def compute_procurement_plan(
    predictions: List[StockoutPrediction],
    redistribution_proposals: List[RedistributionProposalItem],
    medicines_by_id: Dict[str, dict],
    suppliers_by_id: Dict[str, dict],
    open_po_qty_by_pair: Dict[Tuple[str, str], int],
    pending_transfer_in_by_pair: Dict[Tuple[str, str], int],
    reference_date: Optional[date] = None,
) -> List[ProcurementRecommendation]:
    """
    Compute net supplier procurement recommendations.

    Avoids unnecessary purchases by netting:
    - Current usable stock
    - Open purchase orders (SUBMITTED, APPROVED, IN_TRANSIT, PARTIALLY_RECEIVED)
    - Pending incoming transfers (APPROVED, IN_TRANSIT)
    - Feasible redistribution proposals from surplus facilities
    """
    today = reference_date or date.today()

    redistrib_in: Dict[Tuple[str, str], int] = {}
    for prop in redistribution_proposals:
        key = (prop.destination_facility_id, prop.medicine_id)
        redistrib_in[key] = redistrib_in.get(key, 0) + prop.quantity

    recommendations: List[ProcurementRecommendation] = []

    for pred in predictions:
        key = (pred.facility_id, pred.medicine_id)
        med = medicines_by_id.get(pred.medicine_id, {})
        sup_id = str(med["default_supplier_id"]) if med.get("default_supplier_id") else None
        sup = suppliers_by_id.get(sup_id, {}) if sup_id else {}

        lead_time = int(sup.get("lead_time_days", pred.supplier_lead_time_days))
        unit_cost = float(med.get("unit_cost_usd", 1.0))

        open_po = open_po_qty_by_pair.get(key, 0)
        pending_xfer = pending_transfer_in_by_pair.get(key, 0)
        feasible_redistrib = redistrib_in.get(key, 0)

        # Target stock covers lead time + safety stock + 30-day replenishment cycle
        target_stock = math.ceil(pred.reorder_point + (pred.forecast_daily_demand * REPLENISHMENT_CYCLE_DAYS))

        gross_position = pred.usable_stock + open_po + pending_xfer
        gross_deficit = max(0, target_stock - gross_position)
        net_deficit = max(0, gross_deficit - feasible_redistrib)
        avoided_qty = min(gross_deficit, feasible_redistrib)

        # Only trigger procurement when inventory position is at/below reorder point or net deficit > 0
        if gross_position + feasible_redistrib > pred.reorder_point and pred.risk_level not in ("CRITICAL", "HIGH"):
            continue
        if net_deficit <= 0 and avoided_qty <= 0:
            continue

        if pred.days_of_stock is not None:
            days_until_rop = max(0, int(math.floor(pred.days_of_stock - lead_time)))
            order_date = today + timedelta(days=days_until_rop)
        else:
            order_date = today

        if net_deficit > 0:
            rationale = (
                f"Target stock {target_stock} units (ROP {pred.reorder_point:.0f} + 30d cycle). "
                f"Current position ({pred.usable_stock} usable + {open_po} open PO + {pending_xfer} incoming) "
                f"plus {feasible_redistrib} redistributable units leaves a net requirement of {net_deficit} units."
            )
        else:
            rationale = (
                f"Procurement avoided: {feasible_redistrib} units can be redistributed from surplus facilities, "
                f"fully covering the {gross_deficit}-unit deficit."
            )

        recommendations.append(
            ProcurementRecommendation(
                facility_id=pred.facility_id,
                facility_name=pred.facility_name,
                medicine_id=pred.medicine_id,
                medicine_name=pred.medicine_name,
                sku_code=pred.sku_code,
                supplier_id=sup_id,
                supplier_name=sup.get("name", "Regional Medical Supplier"),
                supplier_lead_time_days=lead_time,
                usable_stock=pred.usable_stock,
                open_po_quantity=open_po,
                pending_incoming_transfer_qty=pending_xfer,
                feasible_redistribution_qty=feasible_redistrib,
                forecast_daily_demand=pred.forecast_daily_demand,
                safety_stock=pred.safety_stock,
                reorder_point=pred.reorder_point,
                target_stock_level=target_stock,
                recommended_order_qty=net_deficit,
                unit_cost_usd=unit_cost,
                estimated_cost_usd=round(net_deficit * unit_cost, 2),
                recommended_order_date=order_date,
                avoided_purchase_qty=avoided_qty,
                rationale=rationale,
            )
        )

    recommendations.sort(key=lambda r: (-r.recommended_order_qty, r.recommended_order_date))
    return recommendations
