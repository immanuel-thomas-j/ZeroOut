"""Shared API computation helpers for FastAPI routers."""

from typing import Any, Dict, List

from app.engines.expiry import analyze_facility_medicine_batches
from app.engines.forecasting import build_stockout_prediction
from app.schemas.domain import ExpiryAnalysisItem, StockoutPrediction


def compute_all_predictions(snapshot: Dict[str, Any]) -> List[StockoutPrediction]:
    """Compute stockout predictions for every active facility-medicine inventory policy."""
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
    return preds


def compute_expiry_items(
    snapshot: Dict[str, Any],
    preds: List[StockoutPrediction],
    near_expiry_days: int = 90,
) -> List[ExpiryAnalysisItem]:
    """Compute batch-level FEFO expiry analysis from a loaded snapshot and predictions."""
    forecast_by_pair = {(p.facility_id, p.medicine_id): p.forecast_daily_demand for p in preds}
    facility_names = {fid: f["name"] for fid, f in snapshot["facilities_by_id"].items()}
    return analyze_facility_medicine_batches(
        batches=snapshot["batches"],
        facility_names=facility_names,
        medicine_info=snapshot["medicines_by_id"],
        forecast_by_pair=forecast_by_pair,
        near_expiry_days=near_expiry_days,
    )
