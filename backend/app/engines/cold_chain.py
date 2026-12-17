"""Cold-Chain Excursion Monitoring & Emergency Replacement Engine (WHO 2°C–8°C)."""

import base64
import csv
from datetime import date, datetime, timezone
import io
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


MAX_LOGGER_BYTES = 2 * 1024 * 1024  # 2 MB
MAX_LOGGER_ROWS = 20_000


def _parse_temperature_token(token: str) -> tuple[float, float, str] | None:
    """Parse a temperature token into (temp_c, original_value, original_unit).

    Supports Celsius (°C/C) and Fahrenheit (°F/F). Raises ValueError on unsupported units.
    """
    raw = token.strip()
    if not raw:
        return None
    upper = raw.upper()
    if upper.endswith("°F") or upper.endswith("F"):
        num_str = raw[:-2].strip() if upper.endswith("°F") else raw[:-1].strip()
        val = float(num_str)
        temp_c = round((val - 32.0) * 5.0 / 9.0, 3)
        return temp_c, val, "F"
    if upper.endswith("°C") or upper.endswith("C"):
        num_str = raw[:-2].strip() if upper.endswith("°C") else raw[:-1].strip()
        val = float(num_str)
        return val, val, "C"
    # Bare number (default Celsius) — reject if it has any other alphabetic/unit suffix
    if any(ch.isalpha() for ch in raw):
        raise ValueError(f"Unsupported temperature unit in '{raw}'. Only Celsius (°C/C) and Fahrenheit (°F/F) are supported.")
    val = float(raw)
    return val, val, "C"


def parse_temperature_logger_file(
    filename: str,
    file_content_base64: str,
    facility_id: str,
    facility_name: str,
    sensor_id: str,
    batches: List[dict],
    medicines_by_id: Dict[str, dict],
    facilities_by_id: Dict[str, dict],
) -> Dict[str, Any]:
    """Parse Berlinger/LogTag-style CSV or TXT temperature logger exports and evaluate excursions."""
    lower = filename.lower().strip()
    if not (lower.endswith(".csv") or lower.endswith(".txt")):
        raise ValueError("Logger file must be .csv or .txt format.")

    try:
        raw_bytes = base64.b64decode(file_content_base64, validate=True)
    except Exception as exc:
        raise ValueError("Invalid base64 logger file payload.") from exc

    if len(raw_bytes) > MAX_LOGGER_BYTES:
        raise ValueError(f"Logger file exceeds maximum allowed size of {MAX_LOGGER_BYTES // (1024 * 1024)} MB.")

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("Logger file must be UTF-8 encoded.") from exc

    readings: List[Dict[str, Any]] = []
    skipped_malformed = 0
    for line_idx, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        delimiter = ";" if ";" in stripped else ("\t" if "\t" in stripped else ",")
        parts = [p.strip() for p in next(csv.reader([stripped], delimiter=delimiter))]
        if len(parts) < 2:
            skipped_malformed += 1
            continue
        ts_val = parts[0]
        if not ts_val:
            skipped_malformed += 1
            continue

        parsed_temp = None
        for token in parts[1:]:
            if not token:
                continue
            try:
                parsed_temp = _parse_temperature_token(token)
                if parsed_temp is not None:
                    break
            except ValueError as unit_exc:
                # Propagate explicit unsupported unit errors; skip obvious header words
                if "Unsupported temperature unit" in str(unit_exc) and any(c.isdigit() for c in token):
                    raise
                continue

        if parsed_temp is None:
            if line_idx > 1:
                skipped_malformed += 1
            continue

        if len(readings) >= MAX_LOGGER_ROWS:
            raise ValueError(f"Logger file exceeds maximum allowed {MAX_LOGGER_ROWS} readings.")

        temp_c, orig_val, orig_unit = parsed_temp
        readings.append(
            {
                "timestamp": ts_val,
                "temperature_c": temp_c,
                "original_value": orig_val,
                "original_unit": orig_unit,
            }
        )

    if not readings:
        raise ValueError("No valid temperature readings found in logger file.")

    temps = [r["temperature_c"] for r in readings]
    excursions = [
        r for r in readings if r["temperature_c"] < COLD_CHAIN_MIN_C or r["temperature_c"] > COLD_CHAIN_MAX_C
    ]

    if not excursions:
        return {
            "filename": filename,
            "sensor_id": sensor_id,
            "readings_count": len(readings),
            "skipped_malformed_count": skipped_malformed,
            "excursion_readings_count": 0,
            "min_temp_c": round(min(temps), 2),
            "max_temp_c": round(max(temps), 2),
            "avg_temp_c": round(sum(temps) / len(temps), 2),
            "is_excursion": False,
            "excursion_type": "NORMAL",
            "quarantined_batches": [],
            "emergency_replacements": [],
            "message": f"Logger {filename}: {len(readings)} readings all within {COLD_CHAIN_MIN_C}–{COLD_CHAIN_MAX_C}°C.",
        }

    # Evaluate worst excursion (furthest outside 2–8°C)
    worst = max(
        excursions,
        key=lambda r: max(COLD_CHAIN_MIN_C - r["temperature_c"], r["temperature_c"] - COLD_CHAIN_MAX_C),
    )
    est_duration = max(15, len(excursions) * 15)
    evaluation = evaluate_cold_chain_reading(
        facility_id=facility_id,
        facility_name=facility_name,
        temperature_c=worst["temperature_c"],
        duration_minutes=est_duration,
        sensor_id=sensor_id,
        batches=batches,
        medicines_by_id=medicines_by_id,
        facilities_by_id=facilities_by_id,
    )
    return {
        **evaluation,
        "filename": filename,
        "readings_count": len(readings),
        "skipped_malformed_count": skipped_malformed,
        "excursion_readings_count": len(excursions),
        "worst_original_value": worst["original_value"],
        "worst_original_unit": worst["original_unit"],
        "min_temp_c": round(min(temps), 2),
        "max_temp_c": round(max(temps), 2),
        "avg_temp_c": round(sum(temps) / len(temps), 2),
    }
