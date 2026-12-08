"""Constraint-based Smart Redistribution Optimization Engine."""

from datetime import date
from typing import Dict, List, Optional, Tuple
import math

from app.schemas.domain import RedistributionProposalItem, StockoutPrediction

EARTH_RADIUS_KM = 6371.0
MIN_SHELF_LIFE_BUFFER_DAYS = 14
DONOR_REVIEW_HORIZON_DAYS = 7


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance between two coordinates in kilometers."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(EARTH_RADIUS_KM * c, 2)


def estimate_transit_hours(distance_km: float, extra_delay_hours: float = 0.0) -> float:
    """Estimate road transit time assuming 40 km/h average regional speed + 1.0h dispatch buffer."""
    return round((distance_km / 40.0) + 1.0 + extra_delay_hours, 1)


def optimize_redistribution(
    predictions: List[StockoutPrediction],
    batches: List[dict],
    facilities_by_id: Dict[str, dict],
    reference_date: Optional[date] = None,
    extra_transit_delay_hours: float = 0.0,
) -> List[RedistributionProposalItem]:
    """
    Generate optimal, constraint-respecting inter-facility transfer proposals.

    Hard constraints:
    1. Donor usable stock after transfer MUST remain >= donor safety_stock + 7-day demand buffer.
    2. Only non-expired, ACTIVE batches with days_until_expiry > transit_days + 14 are eligible.
    3. FEFO batch ordering at donor (near-expiry eligible stock prioritized to prevent wastage).
    4. Recipient deficit is capped at target stock (reorder_point + 14 days demand) - usable_stock.
    """
    today = reference_date or date.today()

    # Index predictions by (facility_id, medicine_id)
    pred_map: Dict[Tuple[str, str], StockoutPrediction] = {
        (p.facility_id, p.medicine_id): p for p in predictions
    }

    # Group eligible active batches by (facility_id, medicine_id), sorted FEFO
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
        key = (str(b["facility_id"]), str(b["medicine_id"]))
        batch_pool.setdefault(key, []).append({**b, "_usable": usable, "_expiry": exp})

    for key in batch_pool:
        batch_pool[key].sort(key=lambda x: x["_expiry"])

    # Track remaining donor transferable surplus per (facility_id, medicine_id)
    donor_surplus_left: Dict[Tuple[str, str], int] = {}
    donor_usable_tracker: Dict[Tuple[str, str], int] = {}
    for key, p in pred_map.items():
        donor_buffer = p.safety_stock + math.ceil(p.forecast_daily_demand * DONOR_REVIEW_HORIZON_DAYS)
        safe_surplus = max(0, p.usable_stock - donor_buffer)
        donor_surplus_left[key] = safe_surplus
        donor_usable_tracker[key] = p.usable_stock

    # Identify needy recipients (CRITICAL or HIGH risk), sorted by urgency
    recipients = [
        p for p in predictions if p.risk_level in ("CRITICAL", "HIGH")
    ]
    recipients.sort(
        key=lambda p: (
            0 if p.risk_level == "CRITICAL" else 1,
            p.days_of_stock if p.days_of_stock is not None else 9999.0,
        )
    )

    proposals: List[RedistributionProposalItem] = []

    for rec in recipients:
        rec_fac = facilities_by_id.get(rec.facility_id)
        if not rec_fac:
            continue

        # Target coverage: reorder point + 14 days of demand
        target_level = math.ceil(rec.reorder_point + (rec.forecast_daily_demand * 14))
        deficit = max(0, target_level - rec.usable_stock)
        if deficit <= 0:
            continue

        rec_usable_current = rec.usable_stock

        # Rank candidate donors for this medicine
        candidates = []
        for (dfid, dmid), surplus in donor_surplus_left.items():
            if dmid != rec.medicine_id or dfid == rec.facility_id or surplus <= 0:
                continue
            don_fac = facilities_by_id.get(dfid)
            if not don_fac:
                continue
            dist_km = haversine_km(
                float(don_fac["latitude"]),
                float(don_fac["longitude"]),
                float(rec_fac["latitude"]),
                float(rec_fac["longitude"]),
            )
            transit_hrs = estimate_transit_hours(dist_km, extra_transit_delay_hours)
            candidates.append((dfid, don_fac, dist_km, transit_hrs))

        # Evaluate each candidate donor's FEFO batches
        scored_allocations = []
        for dfid, don_fac, dist_km, transit_hrs in candidates:
            transit_days = math.ceil(transit_hrs / 24.0)
            min_required_days = transit_days + MIN_SHELF_LIFE_BUFFER_DAYS

            for batch in batch_pool.get((dfid, rec.medicine_id), []):
                if batch["_usable"] <= 0:
                    continue
                days_left = (batch["_expiry"] - today).days
                if days_left <= min_required_days:
                    continue

                # Score: higher is better
                urgency_weight = 100.0 if rec.risk_level == "CRITICAL" else 60.0
                expiry_rescue_bonus = 35.0 if days_left <= 90 else 0.0
                distance_penalty = min(40.0, dist_km * 0.15)
                score = round(urgency_weight + expiry_rescue_bonus - distance_penalty, 2)
                scored_allocations.append((score, dfid, don_fac, dist_km, transit_hrs, batch))

        scored_allocations.sort(key=lambda x: x[0], reverse=True)

        for score, dfid, don_fac, dist_km, transit_hrs, batch in scored_allocations:
            if deficit <= 0:
                break
            don_key = (dfid, rec.medicine_id)
            avail_surplus = donor_surplus_left.get(don_key, 0)
            if avail_surplus <= 0 or batch["_usable"] <= 0:
                continue

            qty = min(deficit, avail_surplus, batch["_usable"])
            if qty <= 0:
                continue

            don_pred = pred_map[don_key]
            donor_before = donor_usable_tracker[don_key]
            donor_after = donor_before - qty

            # Double-check hard safety stock invariant
            if donor_after < don_pred.safety_stock:
                continue

            rec_days_before = (
                round(rec_usable_current / rec.forecast_daily_demand, 1)
                if rec.forecast_daily_demand > 0
                else None
            )
            rec_usable_after = rec_usable_current + qty
            rec_days_after = (
                round(rec_usable_after / rec.forecast_daily_demand, 1)
                if rec.forecast_daily_demand > 0
                else None
            )

            days_to_exp = (batch["_expiry"] - today).days
            priority = "CRITICAL" if rec.risk_level == "CRITICAL" else "HIGH"
            justification = (
                f"{rec.facility_name} has {rec.risk_level} stockout risk "
                f"({rec_days_before if rec_days_before is not None else 'N/A'}d cover). "
                f"{don_fac['name']} holds {avail_surplus} surplus units above its safety buffer "
                f"({don_pred.safety_stock} units). Batch {batch['batch_number']} expires in {days_to_exp}d "
                f"and can reach destination in ~{transit_hrs}h ({dist_km} km)."
            )

            proposals.append(
                RedistributionProposalItem(
                    proposal_key=f"{dfid}:{rec.facility_id}:{batch['id']}",
                    source_facility_id=dfid,
                    source_facility_name=don_fac["name"],
                    destination_facility_id=rec.facility_id,
                    destination_facility_name=rec.facility_name,
                    medicine_id=rec.medicine_id,
                    medicine_name=rec.medicine_name,
                    sku_code=rec.sku_code,
                    batch_id=str(batch["id"]),
                    batch_number=str(batch["batch_number"]),
                    batch_expiry_date=batch["_expiry"],
                    quantity=qty,
                    donor_usable_before=donor_before,
                    donor_usable_after=donor_after,
                    donor_safety_stock=don_pred.safety_stock,
                    recipient_days_before=rec_days_before,
                    recipient_days_after=rec_days_after,
                    distance_km=dist_km,
                    estimated_transit_hours=transit_hrs,
                    priority=priority,
                    score=score,
                    justification=justification,
                )
            )

            # Update mutable trackers
            donor_surplus_left[don_key] -= qty
            donor_usable_tracker[don_key] = donor_after
            batch["_usable"] -= qty
            deficit -= qty
            rec_usable_current = rec_usable_after

    proposals.sort(key=lambda p: (0 if p.priority == "CRITICAL" else 1, -p.score))
    return proposals
