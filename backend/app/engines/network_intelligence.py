"""
Network Intelligence Engine — Unified Multi-Facility Decision System
===================================================================
Connects demand forecasting, FEFO expiry, multi-objective redistribution,
cascading shortage prevention, counterfactual comparison, and explainable
recommendation evidence into a single ranked intervention feed.
"""

from datetime import date
from typing import Any, Dict, List, Optional, Tuple
import math

from app.engines.redistribution import estimate_transit_hours, haversine_km
from app.schemas.domain import ExpiryAnalysisItem, StockoutPrediction

MIN_SHELF_LIFE_BUFFER_DAYS = 14
DONOR_SURGE_HORIZON_DAYS = 10


def compute_network_interventions(
    predictions: List[StockoutPrediction],
    expiry_items: List[ExpiryAnalysisItem],
    batches: List[dict],
    facilities_by_id: Dict[str, dict],
    medicines_by_id: Dict[str, dict],
    suppliers_by_id: Dict[str, dict],
    reference_date: Optional[date] = None,
) -> Dict[str, Any]:
    """
    Evaluate the entire healthcare network per medicine and produce:
    1. Ranked multi-objective interventions with counterfactuals (A: Do Nothing, B: Transfer, C: Procure)
    2. Cascading shortage alerts (secondary risks if a donor or supplier is disrupted)
    3. Explicit rejected-alternative explanations (e.g., rejecting a donor with surge vulnerability)
    """
    today = reference_date or date.today()

    pred_by_pair: Dict[Tuple[str, str], StockoutPrediction] = {
        (p.facility_id, p.medicine_id): p for p in predictions
    }
    expiry_by_batch: Dict[str, ExpiryAnalysisItem] = {
        e.batch_id: e for e in expiry_items
    }

    # Active non-expired batches grouped by (facility_id, medicine_id), FEFO sorted
    batch_pool: Dict[Tuple[str, str], List[dict]] = {}
    for b in batches:
        if b.get("status") != "ACTIVE":
            continue
        usable = int(b.get("quantity_on_hand", 0)) - int(b.get("reserved_quantity", 0))
        if usable <= 0:
            continue
        exp = (
            b["expiry_date"]
            if isinstance(b["expiry_date"], date)
            else date.fromisoformat(str(b["expiry_date"]))
        )
        if exp <= today:
            continue
        k = (str(b["facility_id"]), str(b["medicine_id"]))
        batch_pool.setdefault(k, []).append({**b, "_usable": usable, "_expiry": exp})

    for k in batch_pool:
        batch_pool[k].sort(key=lambda x: x["_expiry"])

    # Compute donor surge-safe surplus:
    # A donor must retain safety_stock + (surge_daily_demand * DONOR_SURGE_HORIZON_DAYS)
    # where surge_daily_demand = forecast_daily + 1.65 * std_dev
    donor_safe_surplus: Dict[Tuple[str, str], int] = {}
    donor_naive_surplus: Dict[Tuple[str, str], int] = {}
    for k, p in pred_by_pair.items():
        surge_daily = p.forecast_daily_demand + (1.65 * p.demand_std_dev)
        surge_buffer = p.safety_stock + math.ceil(surge_daily * DONOR_SURGE_HORIZON_DAYS)
        naive_buffer = p.safety_stock + math.ceil(p.forecast_daily_demand * 5)
        donor_safe_surplus[k] = max(0, p.usable_stock - surge_buffer)
        donor_naive_surplus[k] = max(0, p.usable_stock - naive_buffer)

    needy = [p for p in predictions if p.risk_level in ("CRITICAL", "HIGH")]
    needy.sort(
        key=lambda p: (
            0 if p.risk_level == "CRITICAL" else 1,
            p.days_of_stock if p.days_of_stock is not None else 9999.0,
        )
    )

    interventions: List[Dict[str, Any]] = []
    cascading_risks: List[Dict[str, Any]] = []

    # Track cascading risks: if a facility's stock relies on a single supplier with >7d lead time
    # or has high CV (>= 0.35) while holding < 18d cover
    for p in predictions:
        if p.risk_level in ("MEDIUM", "LOW") and p.days_of_stock is not None:
            surge_daily = p.forecast_daily_demand + (1.65 * p.demand_std_dev)
            surge_days = round(p.usable_stock / surge_daily, 1) if surge_daily > 0 else p.days_of_stock
            if surge_days <= p.supplier_lead_time_days:
                cascading_risks.append(
                    {
                        "facility_id": p.facility_id,
                        "facility_name": p.facility_name,
                        "medicine_id": p.medicine_id,
                        "medicine_name": p.medicine_name,
                        "sku_code": p.sku_code,
                        "baseline_days": p.days_of_stock,
                        "surge_days": surge_days,
                        "lead_time_days": p.supplier_lead_time_days,
                        "trigger": f"Demand surge (+1.65σ to {surge_daily:.1f}/day) or supplier delay breaches {p.supplier_lead_time_days}d lead-time buffer.",
                    }
                )

    for rec in needy:
        rec_fac = facilities_by_id.get(rec.facility_id)
        med = medicines_by_id.get(rec.medicine_id, {})
        if not rec_fac:
            continue

        sup = suppliers_by_id.get(str(med.get("default_supplier_id") or ""), {})
        lead_time = int(sup.get("lead_time_days", rec.supplier_lead_time_days))
        unit_cost = float(med.get("unit_cost_usd", 1.0))

        target_level = math.ceil(rec.reorder_point + (rec.forecast_daily_demand * 14))
        deficit = max(0, target_level - rec.usable_stock)
        if deficit <= 0:
            continue

        rejected_alternatives: List[Dict[str, str]] = []
        candidates: List[Tuple[float, str, dict, float, float, dict, int]] = []

        for (dfid, dmid), don_pred in pred_by_pair.items():
            if dmid != rec.medicine_id or dfid == rec.facility_id:
                continue
            don_fac = facilities_by_id.get(dfid)
            if not don_fac:
                continue

            safe_surplus = donor_safe_surplus.get((dfid, dmid), 0)
            naive_surplus = donor_naive_surplus.get((dfid, dmid), 0)

            # Cascading shortage guard: reject donor if naive surplus exists but surge-safe surplus is 0
            if safe_surplus <= 0:
                if naive_surplus > 0 or don_pred.usable_stock > don_pred.safety_stock:
                    surge_daily = don_pred.forecast_daily_demand + (1.65 * don_pred.demand_std_dev)
                    rejected_alternatives.append(
                        {
                            "facility_name": don_fac["name"],
                            "reason": (
                                f"Rejected to prevent cascading shortage: holds {don_pred.usable_stock} units, "
                                f"but under +1.65σ surge ({surge_daily:.1f}/day) donating would breach its "
                                f"{DONOR_SURGE_HORIZON_DAYS}d + safety buffer ({don_pred.safety_stock} units)."
                            ),
                        }
                    )
                continue

            dist_km = haversine_km(
                float(don_fac["latitude"]),
                float(don_fac["longitude"]),
                float(rec_fac["latitude"]),
                float(rec_fac["longitude"]),
            )
            transit_hrs = estimate_transit_hours(dist_km)
            transit_days = math.ceil(transit_hrs / 24.0)
            min_shelf_days = transit_days + MIN_SHELF_LIFE_BUFFER_DAYS

            valid_batch = None
            for b in batch_pool.get((dfid, rec.medicine_id), []):
                if b["_usable"] <= 0:
                    continue
                days_left = (b["_expiry"] - today).days
                if days_left <= min_shelf_days:
                    continue
                valid_batch = b
                break

            if not valid_batch:
                rejected_alternatives.append(
                    {
                        "facility_name": don_fac["name"],
                        "reason": f"Rejected: no active batch meets minimum {min_shelf_days}d shelf-life after transit.",
                    }
                )
                continue

            qty = min(deficit, safe_surplus, valid_batch["_usable"])
            if qty <= 0:
                continue

            # Multi-objective score:
            # 1. Shortage severity (0-40)
            severity_score = 40.0 if rec.risk_level == "CRITICAL" else 24.0
            # 2. Expiry / wastage rescued (0-25)
            exp_item = expiry_by_batch.get(str(valid_batch["id"]))
            wastage_avoided = min(qty, exp_item.potential_wastage_units) if exp_item else 0
            expiry_score = min(25.0, (wastage_avoided / max(1, qty)) * 25.0)
            # 3. Donor safety margin after transfer (0-15)
            donor_after = don_pred.usable_stock - qty
            donor_days_after = (
                donor_after / don_pred.forecast_daily_demand
                if don_pred.forecast_daily_demand > 0
                else 60.0
            )
            margin_score = min(15.0, (donor_days_after / 30.0) * 15.0)
            # 4. Transit speed (0-20, faster is higher)
            speed_score = max(0.0, 20.0 - (transit_hrs * 0.8))

            total_score = round(severity_score + expiry_score + margin_score + speed_score, 1)
            candidates.append((total_score, dfid, don_fac, dist_km, transit_hrs, valid_batch, qty))

        if not candidates:
            continue

        candidates.sort(key=lambda x: x[0], reverse=True)
        best_score, dfid, don_fac, dist_km, transit_hrs, best_batch, qty = candidates[0]

        # Record suboptimal valid donors as rejected alternatives for full explainability
        for alt_score, _, alt_fac, alt_dist, alt_hrs, _, _ in candidates[1:3]:
            rejected_alternatives.append(
                {
                    "facility_name": alt_fac["name"],
                    "reason": (
                        f"Lower multi-objective score ({alt_score} vs {best_score}): "
                        f"{alt_dist} km / ~{alt_hrs}h transit or lower expiry-rescue efficiency."
                    ),
                }
            )

        don_pred = pred_by_pair[(dfid, rec.medicine_id)]
        exp_item = expiry_by_batch.get(str(best_batch["id"]))
        wastage_units_avoided = min(qty, exp_item.potential_wastage_units) if exp_item else 0
        wastage_value_avoided = round(wastage_units_avoided * unit_cost, 2)

        rec_days_before = rec.days_of_stock or 0.0
        rec_days_after = (
            round((rec.usable_stock + qty) / rec.forecast_daily_demand, 1)
            if rec.forecast_daily_demand > 0
            else None
        )
        donor_after = don_pred.usable_stock - qty
        donor_days_after = (
            round(donor_after / don_pred.forecast_daily_demand, 1)
            if don_pred.forecast_daily_demand > 0
            else None
        )

        # Counterfactuals: A (Do Nothing), B (Transfer), C (Procure Only)
        stockout_exposure_days_po = max(0.0, round(lead_time - rec_days_before, 1))
        po_cost = round(qty * unit_cost, 2)

        interventions.append(
            {
                "rank_score": best_score,
                "priority": "CRITICAL" if rec.risk_level == "CRITICAL" else "HIGH",
                "medicine_id": rec.medicine_id,
                "medicine_name": rec.medicine_name,
                "sku_code": rec.sku_code,
                "source_facility_id": dfid,
                "source_facility_name": don_fac["name"],
                "destination_facility_id": rec.facility_id,
                "destination_facility_name": rec.facility_name,
                "batch_id": str(best_batch["id"]),
                "batch_number": str(best_batch["batch_number"]),
                "batch_expiry_date": best_batch["_expiry"].isoformat(),
                "recommended_quantity": qty,
                "distance_km": dist_km,
                "estimated_transit_hours": transit_hrs,
                "wastage_units_avoided": wastage_units_avoided,
                "wastage_value_avoided_usd": wastage_value_avoided,
                "counterfactuals": {
                    "do_nothing": {
                        "label": "Scenario A: Do Nothing",
                        "days_until_stockout": rec_days_before,
                        "wastage_risk_usd": wastage_value_avoided,
                        "outcome": f"{rec.facility_name} stocks out in {rec_days_before}d.",
                    },
                    "redistribute": {
                        "label": f"Scenario B: Redistribute {qty} Units",
                        "recipient_days_after": rec_days_after,
                        "donor_days_after": donor_days_after,
                        "transit_hours": transit_hrs,
                        "procurement_cost_usd": 0.0,
                        "wastage_avoided_usd": wastage_value_avoided,
                        "outcome": f"Coverage extends to {rec_days_after}d in ~{transit_hrs}h; donor retains {donor_after} units.",
                    },
                    "procure_only": {
                        "label": f"Scenario C: Procure {qty} Units",
                        "supplier_lead_time_days": lead_time,
                        "stockout_gap_days": stockout_exposure_days_po,
                        "estimated_cost_usd": po_cost,
                        "outcome": (
                            f"Costs ${po_cost:,.2f} and leaves {stockout_exposure_days_po}d stockout exposure during {lead_time}d delivery."
                        ),
                    },
                },
                "explainability": {
                    "why_action_necessary": (
                        f"{rec.facility_name} holds {rec.usable_stock} usable units ({rec_days_before}d cover) "
                        f"at {rec.forecast_daily_demand}/day demand (ROP {rec.reorder_point:.0f})."
                    ),
                    "why_facility_selected": (
                        f"{don_fac['name']} holds {don_pred.usable_stock} units and maintains {donor_days_after}d cover "
                        f"even after donating {qty} units; Batch {best_batch['batch_number']} reaches destination in ~{transit_hrs}h."
                    ),
                    "why_quantity_recommended": (
                        f"{qty} units bridges the immediate deficit toward target coverage while respecting "
                        f"donor safety stock ({don_pred.safety_stock}) + {DONOR_SURGE_HORIZON_DAYS}d surge buffer."
                    ),
                    "rejected_alternatives": rejected_alternatives,
                    "uncertainty_note": (
                        f"Recipient demand CV={rec.demand_cv:.2f} (σ={rec.demand_std_dev:.1f}/day); "
                        f"supplier lead time is {lead_time}d."
                    ),
                },
            }
        )

        # Deduct allocated surplus so subsequent medicines/facilities see accurate remaining capacity
        donor_safe_surplus[(dfid, rec.medicine_id)] = max(0, donor_safe_surplus[(dfid, rec.medicine_id)] - qty)
        best_batch["_usable"] -= qty

    interventions.sort(key=lambda x: (-x["rank_score"], -x["wastage_value_avoided_usd"]))
    for idx, item in enumerate(interventions, start=1):
        item["rank"] = idx

    return {
        "summary": {
            "ranked_interventions_count": len(interventions),
            "total_units_redistributable": sum(i["recommended_quantity"] for i in interventions),
            "total_wastage_avoided_usd": round(sum(i["wastage_value_avoided_usd"] for i in interventions), 2),
            "total_po_cost_avoided_usd": round(
                sum(i["counterfactuals"]["procure_only"]["estimated_cost_usd"] for i in interventions), 2
            ),
            "cascading_risks_detected": len(cascading_risks),
        },
        "interventions": interventions,
        "cascading_risks": cascading_risks[:12],
    }
