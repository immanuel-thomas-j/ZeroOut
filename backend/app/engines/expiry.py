"""Batch-level FEFO expiry intelligence and wastage prevention engine."""

from datetime import date
from typing import Dict, List, Optional
import math

from app.schemas.domain import ExpiryAnalysisItem


def analyze_facility_medicine_batches(
    batches: List[dict],
    facility_names: Dict[str, str],
    medicine_info: Dict[str, dict],
    forecast_by_pair: Dict[tuple, float],
    reference_date: Optional[date] = None,
    near_expiry_days: int = 90,
) -> List[ExpiryAnalysisItem]:
    """
    Evaluate every active batch using First-Expired-First-Out (FEFO) consumption sequencing.

    Does not naively mark all near-expiry stock as wasted: sequentially allocates
    expected local consumption across FEFO-ordered batches first, then flags only
    the unconsumed remainder before expiry as potential wastage / redistributable stock.
    """
    today = reference_date or date.today()
    grouped: Dict[tuple, List[dict]] = {}
    for b in batches:
        if b.get("status") not in ("ACTIVE", "EXPIRED") or int(b.get("quantity_on_hand", 0)) <= 0:
            continue
        key = (str(b["facility_id"]), str(b["medicine_id"]))
        grouped.setdefault(key, []).append(b)

    results: List[ExpiryAnalysisItem] = []

    for (fid, mid), fac_batches in grouped.items():
        # Sort strictly by expiry_date ascending (FEFO)
        ordered = sorted(fac_batches, key=lambda x: str(x["expiry_date"]))
        daily_demand = max(0.0, float(forecast_by_pair.get((fid, mid), 0.0)))
        med = medicine_info.get(mid, {})
        fname = facility_names.get(fid, "Unknown Facility")

        cumulative_prior_days_consumed = 0.0

        for idx, batch in enumerate(ordered, start=1):
            exp_date = (
                batch["expiry_date"]
                if isinstance(batch["expiry_date"], date)
                else date.fromisoformat(str(batch["expiry_date"]))
            )
            mfg_date = (
                batch["manufactured_date"]
                if isinstance(batch["manufactured_date"], date)
                else date.fromisoformat(str(batch["manufactured_date"]))
            )
            qty_on_hand = int(batch["quantity_on_hand"])
            reserved = int(batch.get("reserved_quantity", 0))
            usable = max(0, qty_on_hand - reserved)
            unit_cost = float(batch.get("unit_cost_usd", med.get("unit_cost_usd", 1.0)))
            days_until = (exp_date - today).days

            if days_until <= 0:
                expiry_status = "EXPIRED"
                expected_before_exp = 0.0
                wastage_units = qty_on_hand
                redistributable = 0
            else:
                # Under FEFO, this batch starts being consumed only after earlier-expiring batches are used
                total_demand_window = daily_demand * days_until
                remaining_demand_for_this_batch = max(0.0, total_demand_window - cumulative_prior_days_consumed)
                expected_before_exp = round(min(float(usable), remaining_demand_for_this_batch), 1)
                cumulative_prior_days_consumed += expected_before_exp

                wastage_units = max(0, int(math.floor(usable - expected_before_exp)))
                # Only non-expired stock with > 14 days shelf life and exceeding local consumption is safely redistributable
                redistributable = wastage_units if days_until > 14 else 0

                if days_until <= 30:
                    expiry_status = "CRITICAL_EXPIRY"
                elif days_until <= near_expiry_days:
                    expiry_status = "NEAR_EXPIRY"
                else:
                    expiry_status = "SAFE"

            results.append(
                ExpiryAnalysisItem(
                    batch_id=str(batch["id"]),
                    batch_number=str(batch["batch_number"]),
                    facility_id=fid,
                    facility_name=fname,
                    medicine_id=mid,
                    medicine_name=med.get("name", "Unknown Medicine"),
                    sku_code=med.get("sku_code", ""),
                    quantity_on_hand=qty_on_hand,
                    reserved_quantity=reserved,
                    usable_quantity=usable,
                    unit_cost_usd=unit_cost,
                    manufactured_date=mfg_date,
                    expiry_date=exp_date,
                    days_until_expiry=days_until,
                    fefo_rank=idx,
                    forecast_daily_demand=daily_demand,
                    expected_consumption_before_expiry=expected_before_exp,
                    potential_wastage_units=wastage_units,
                    potential_wastage_value_usd=round(wastage_units * unit_cost, 2),
                    redistributable_units=redistributable,
                    expiry_status=expiry_status,
                )
            )

    results.sort(key=lambda item: (item.days_until_expiry, -item.potential_wastage_value_usd))
    return results
