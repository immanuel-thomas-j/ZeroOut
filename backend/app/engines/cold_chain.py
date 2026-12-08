"""Cold-Chain Excursion Monitoring & Emergency Replacement Engine (WHO 2°C–8°C)."""

from datetime import date, datetime, timezone
from typing import Any, Dict, List
from uuid import uuid4

from app.engines.redistribution import estimate_transit_hours, haversine_km

COLD_CHAIN_MIN_C = 2.0
COLD_CHAIN_MAX_C = 8.0


def evaluate_cold_chain_reading(
    facility_id: str,
    facility_name: str,
    temperature_c: float,
    duration_minutes: int,
    sensor_id: str,
    batches: List[dict],
    medicines_by_id: Dict[str, dict],
    facilities_by_id: Dict[str, dict],
    reference_date: date | None = None,
) -> Dict[str, Any]:
    """
    Evaluate an IoT fridge temperature reading against WHO 2°C–8°C cold-chain thresholds.

    On excursion (< 2.0°C or > 8.0°C), identifies affected active cold-chain batches
    for quarantine and computes emergency replacement transfer proposals from safe donors.
    """
    today = reference_date or date.today()
    is_excursion = temperature_c < COLD_CHAIN_MIN_C or temperature_c > COLD_CHAIN_MAX_C
    excursion_type = (
        "FREEZE_EXCURSION"
        if temperature_c < COLD_CHAIN_MIN_C
        else ("HEAT_EXCURSION" if temperature_c > COLD_CHAIN_MAX_C else "NORMAL")
    )

    if not is_excursion:
        return {
            "is_excursion": False,
            "excursion_type": "NORMAL",
            "temperature_c": temperature_c,
            "safe_range_c": f"{COLD_CHAIN_MIN_C}–{COLD_CHAIN_MAX_C}°C",
            "quarantined_batches": [],
            "emergency_replacements": [],
            "message": f"Sensor {sensor_id} at {facility_name} nominal ({temperature_c:.1f}°C).",
        }

    affected_batches: List[dict] = []
    needed_by_med: Dict[str, int] = {}

    for b in batches:
        if str(b["facility_id"]) != facility_id or b.get("status") != "ACTIVE":
            continue
        mid = str(b["medicine_id"])
        med = medicines_by_id.get(mid, {})
        if not med.get("requires_cold_chain"):
            continue
        qty = int(b.get("quantity_on_hand", 0))
        if qty <= 0:
            continue
        affected_batches.append(
            {
                "batch_id": str(b["id"]),
                "batch_number": b["batch_number"],
                "medicine_id": mid,
                "medicine_name": med.get("name", "Cold-Chain Medicine"),
                "quantity_quarantined": qty,
                "expiry_date": str(b["expiry_date"]),
            }
        )
        needed_by_med[mid] = needed_by_med.get(mid, 0) + qty

    # Find emergency replacement donors for quarantined cold-chain stock
    rec_fac = facilities_by_id.get(facility_id)
    replacements: List[Dict[str, Any]] = []

    if rec_fac:
        for mid, qty_needed in needed_by_med.items():
            med = medicines_by_id.get(mid, {})
            remaining = qty_needed
            donor_candidates = []

            for b in batches:
                dfid = str(b["facility_id"])
                if dfid == facility_id or str(b["medicine_id"]) != mid or b.get("status") != "ACTIVE":
                    continue
                usable = int(b.get("quantity_on_hand", 0)) - int(b.get("reserved_quantity", 0))
                if usable <= 50:
                    continue
                exp = (
                    b["expiry_date"]
                    if isinstance(b["expiry_date"], date)
                    else date.fromisoformat(str(b["expiry_date"]))
                )
                if (exp - today).days <= 21:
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
                transit_hrs = estimate_transit_hours(dist_km)
                donor_candidates.append((transit_hrs, dist_km, don_fac, b, usable))

            donor_candidates.sort(key=lambda x: x[0])
            for transit_hrs, dist_km, don_fac, b, usable in donor_candidates:
                if remaining <= 0:
                    break
                # Keep at least 50 units safety buffer at donor
                send_qty = min(remaining, usable - 50)
                if send_qty <= 0:
                    continue
                replacements.append(
                    {
                        "source_facility_id": str(don_fac["id"]),
                        "source_facility_name": don_fac["name"],
                        "destination_facility_id": facility_id,
                        "destination_facility_name": facility_name,
                        "medicine_id": mid,
                        "medicine_name": med.get("name", ""),
                        "batch_id": str(b["id"]),
                        "batch_number": b["batch_number"],
                        "quantity": send_qty,
                        "distance_km": dist_km,
                        "estimated_transit_hours": transit_hrs,
                        "priority": "CRITICAL",
                        "justification": (
                            f"Emergency cold-chain replacement after {excursion_type} "
                            f"({temperature_c:.1f}°C for {duration_minutes}m) at {facility_name}."
                        ),
                    }
                )
                remaining -= send_qty

    return {
        "is_excursion": True,
        "excursion_type": excursion_type,
        "temperature_c": temperature_c,
        "duration_minutes": duration_minutes,
        "sensor_id": sensor_id,
        "safe_range_c": f"{COLD_CHAIN_MIN_C}–{COLD_CHAIN_MAX_C}°C",
        "quarantined_batches": affected_batches,
        "emergency_replacements": replacements,
        "message": (
            f"{excursion_type} detected ({temperature_c:.1f}°C for {duration_minutes}m): "
            f"{len(affected_batches)} cold-chain batch(es) quarantined, "
            f"{len(replacements)} emergency replacement transfer(s) proposed."
        ),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "event_id": str(uuid4()),
    }
