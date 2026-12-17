"""Non-mutating What-If Supply Chain Simulation Engine."""

from datetime import date
from typing import Any, Dict, List, Tuple
import math

from app.engines.forecasting import build_stockout_prediction
from app.engines.redistribution import optimize_redistribution
from app.engines.procurement import compute_procurement_plan
from app.schemas.domain import WhatIfSimulationRequest


def run_what_if_simulation(
    req: WhatIfSimulationRequest,
    facilities_by_id: Dict[str, dict],
    medicines_by_id: Dict[str, dict],
    suppliers_by_id: Dict[str, dict],
    inventory_rows: List[dict],
    batches: List[dict],
    consumption_by_pair: Dict[Tuple[str, str], List[Tuple[date, int]]],
    open_po_qty_by_pair: Dict[Tuple[str, str], int],
    pending_transfer_in_by_pair: Dict[Tuple[str, str], int],
    reference_date: date | None = None,
) -> Dict[str, Any]:
    """
    Compare baseline supply-chain state against simulated shocks without mutating database state.
    """
    today = reference_date or date.today()

    def _evaluate(
        demand_mult: float,
        stock_pct: float,
        lead_delta: int,
        transit_delay: float,
    ) -> Dict[str, Any]:
        sim_batches = []
        usable_by_pair: Dict[Tuple[str, str], int] = {}
        reserved_by_pair: Dict[Tuple[str, str], int] = {}

        for b in batches:
            if b.get("status") != "ACTIVE":
                continue
            exp = (
                b["expiry_date"]
                if isinstance(b["expiry_date"], date)
                else date.fromisoformat(str(b["expiry_date"]))
            )
            if exp <= today:
                continue

            fid = str(b["facility_id"])
            mid = str(b["medicine_id"])
            applies = (req.facility_id is None or fid == req.facility_id) and (
                req.medicine_id is None or mid == req.medicine_id
            )

            qty = int(b["quantity_on_hand"])
            res = int(b.get("reserved_quantity", 0))
            if applies and stock_pct != 0.0:
                qty = max(res, int(round(qty * (1.0 + stock_pct / 100.0))))

            sim_batches.append({**b, "quantity_on_hand": qty})
            usable_by_pair[(fid, mid)] = usable_by_pair.get((fid, mid), 0) + max(0, qty - res)
            reserved_by_pair[(fid, mid)] = reserved_by_pair.get((fid, mid), 0) + res

        preds = []
        for inv in inventory_rows:
            fid = str(inv["facility_id"])
            mid = str(inv["medicine_id"])
            fac = facilities_by_id.get(fid)
            med = medicines_by_id.get(mid)
            if not fac or not med:
                continue

            sup = suppliers_by_id.get(str(med.get("default_supplier_id") or ""), {})
            base_lt = int(sup.get("lead_time_days", 7))

            applies = (req.facility_id is None or fid == req.facility_id) and (
                req.medicine_id is None or mid == req.medicine_id
            )
            eff_lt = max(1, base_lt + (lead_delta if applies else 0))

            hist = consumption_by_pair.get((fid, mid), [])
            if applies and demand_mult != 1.0:
                hist = [(d, int(round(q * demand_mult))) for d, q in hist]

            preds.append(
                build_stockout_prediction(
                    facility_id=fid,
                    facility_name=fac["name"],
                    medicine_id=mid,
                    medicine_name=med["name"],
                    sku_code=med["sku_code"],
                    usable_stock=usable_by_pair.get((fid, mid), 0),
                    reserved_stock=reserved_by_pair.get((fid, mid), 0),
                    configured_safety_stock=int(inv.get("safety_stock", 100)),
                    supplier_lead_time_days=eff_lt,
                    consumption_history=hist,
                    reference_date=today,
                )
            )

        proposals = optimize_redistribution(
            predictions=preds,
            batches=sim_batches,
            facilities_by_id=facilities_by_id,
            reference_date=today,
            extra_transit_delay_hours=transit_delay,
        )
        procurement = compute_procurement_plan(
            predictions=preds,
            redistribution_proposals=proposals,
            medicines_by_id=medicines_by_id,
            suppliers_by_id=suppliers_by_id,
            open_po_qty_by_pair=open_po_qty_by_pair,
            pending_transfer_in_by_pair=pending_transfer_in_by_pair,
            reference_date=today,
        )

        critical_count = sum(1 for p in preds if p.risk_level == "CRITICAL")
        high_count = sum(1 for p in preds if p.risk_level == "HIGH")
        total_proc_cost = round(sum(r.estimated_cost_usd for r in procurement), 2)
        total_proc_units = sum(r.recommended_order_qty for r in procurement)
        total_transfer_units = sum(p.quantity for p in proposals)

        return {
            "predictions": preds,
            "proposals": proposals,
            "procurement": procurement,
            "summary": {
                "critical_count": critical_count,
                "high_risk_count": high_count,
                "transfer_proposals_count": len(proposals),
                "transfer_units": total_transfer_units,
                "procurement_units": total_proc_units,
                "procurement_cost_usd": total_proc_cost,
            },
        }

    baseline = _evaluate(1.0, 0.0, 0, 0.0)
    simulated = _evaluate(
        req.demand_multiplier,
        req.stock_adjustment_pct,
        req.lead_time_delta_days,
        req.transit_delay_hours,
    )

    # Build item-level delta comparison for top impacted SKUs
    base_map = {(p.facility_id, p.medicine_id): p for p in baseline["predictions"]}
    comparisons = []
    for sim_p in simulated["predictions"]:
        if req.facility_id and sim_p.facility_id != req.facility_id:
            continue
        if req.medicine_id and sim_p.medicine_id != req.medicine_id:
            continue
        base_p = base_map[(sim_p.facility_id, sim_p.medicine_id)]
        if (
            base_p.risk_level != sim_p.risk_level
            or base_p.days_of_stock != sim_p.days_of_stock
            or base_p.usable_stock != sim_p.usable_stock
        ):
            comparisons.append(
                {
                    "facility_name": sim_p.facility_name,
                    "medicine_name": sim_p.medicine_name,
                    "sku_code": sim_p.sku_code,
                    "baseline_days": base_p.days_of_stock,
                    "simulated_days": sim_p.days_of_stock,
                    "baseline_risk": base_p.risk_level,
                    "simulated_risk": sim_p.risk_level,
                    "baseline_rop": base_p.reorder_point,
                    "simulated_rop": sim_p.reorder_point,
                }
            )

    comparisons.sort(
        key=lambda c: (
            0 if c["simulated_risk"] == "CRITICAL" else 1,
            c["simulated_days"] if c["simulated_days"] is not None else 9999.0,
        )
    )

    return {
        "parameters": req.model_dump(),
        "baseline_summary": baseline["summary"],
        "simulated_summary": simulated["summary"],
        "impacted_items": comparisons[:30],
        "simulated_proposals": [p.model_dump(mode="json") for p in simulated["proposals"][:15]],
        "simulated_procurement": [r.model_dump(mode="json") for r in simulated["procurement"][:15]],
        "is_simulated": True,
    }
