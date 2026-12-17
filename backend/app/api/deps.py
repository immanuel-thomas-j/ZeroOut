"""Shared API computation helpers for FastAPI routers."""

from threading import Lock
from typing import Any, Dict, List, Tuple

from app.engines.expiry import analyze_facility_medicine_batches
from app.engines.forecasting import build_stockout_prediction
from app.schemas.domain import ExpiryAnalysisItem, StockoutPrediction

_computed_lock = Lock()
_predictions_cache: Dict[int, List[StockoutPrediction]] = {}
_expiry_cache: Dict[Tuple[int, int], List[ExpiryAnalysisItem]] = {}


def clear_computed_cache() -> None:
    """Clear memoized predictions and expiry analyses when snapshot is invalidated."""
    with _computed_lock:
        _predictions_cache.clear()
        _expiry_cache.clear()


def compute_all_predictions(snapshot: Dict[str, Any]) -> List[StockoutPrediction]:
    """Compute stockout predictions for every active facility-medicine inventory policy."""
    snap_key = id(snapshot)
    with _computed_lock:
        cached = _predictions_cache.get(snap_key)
        if cached is not None:
            return cached
    preds: List[StockoutPrediction] = []
    for inv in snapshot["inventory_rows"]:
        fid = str(inv["facility_id"])
        mid = str(inv["medicine_id"])
        fac = snapshot["facilities_by_id"].get(fid)
        med = snapshot["medicines_by_id"].get(mid)
        if not fac or not med:
            continue
        sup = snapshot["suppliers_by_id"].get(str(med.get("default_supplier_id") or ""), {})
        lead_time = int(sup.get("lead_time_days", 7))
        preds.append(
            build_stockout_prediction(
                facility_id=fid,
                facility_name=fac["name"],
                medicine_id=mid,
                medicine_name=med["name"],
                sku_code=med["sku_code"],
                usable_stock=snapshot["usable_by_pair"].get((fid, mid), 0),
                reserved_stock=snapshot["reserved_by_pair"].get((fid, mid), 0),
                configured_safety_stock=int(inv.get("safety_stock", 100)),
                supplier_lead_time_days=lead_time,
                consumption_history=snapshot["consumption_by_pair"].get((fid, mid), []),
            )
        )
    with _computed_lock:
        if len(_predictions_cache) > 4:
            _predictions_cache.clear()
        _predictions_cache[snap_key] = preds
    return preds


def compute_expiry_items(
    snapshot: Dict[str, Any],
    preds: List[StockoutPrediction],
    near_expiry_days: int = 90,
) -> List[ExpiryAnalysisItem]:
    """Compute batch-level FEFO expiry analysis from a loaded snapshot and predictions."""
    snap_key = (id(snapshot), near_expiry_days)
    with _computed_lock:
        cached = _expiry_cache.get(snap_key)
        if cached is not None:
            return cached
    forecast_by_pair = {(p.facility_id, p.medicine_id): p.forecast_daily_demand for p in preds}
    facility_names = {fid: f["name"] for fid, f in snapshot["facilities_by_id"].items()}
    items = analyze_facility_medicine_batches(
        batches=snapshot["batches"],
        facility_names=facility_names,
        medicine_info=snapshot["medicines_by_id"],
        forecast_by_pair=forecast_by_pair,
        near_expiry_days=near_expiry_days,
    )
    with _computed_lock:
        if len(_expiry_cache) > 4:
            _expiry_cache.clear()
        _expiry_cache[snap_key] = items
    return items
