"""Deterministic demand forecasting and stockout prediction engine."""

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple
import math
import numpy as np

from app.schemas.domain import RiskLevel, StockoutPrediction


def compute_demand_forecast(
    daily_quantities: List[float],
    alpha: float = 0.30,
) -> Tuple[float, float, float]:
    """
    Compute forecast daily demand, standard deviation, and coefficient of variation.

    Uses a blend of Simple Exponential Smoothing (SES) and recent 14-day moving average
    to balance responsiveness and stability. Safely handles empty or zero-consumption
    histories without division-by-zero.
    """
    if not daily_quantities:
        return 0.0, 0.0, 0.0

    arr = np.array([max(0.0, float(x)) for x in daily_quantities], dtype=float)
    if np.all(arr == 0):
        return 0.0, 0.0, 0.0

    # Simple Exponential Smoothing
    level = float(arr[0])
    for val in arr[1:]:
        level = alpha * float(val) + (1.0 - alpha) * level

    recent_window = arr[-14:] if len(arr) >= 14 else arr
    recent_mean = float(np.mean(recent_window))

    forecast = round(0.6 * level + 0.4 * recent_mean, 2)
    std_dev = round(float(np.std(arr[-30:] if len(arr) >= 30 else arr, ddof=0)), 2)
    cv = round(std_dev / forecast, 2) if forecast > 0 else 0.0
    return forecast, std_dev, cv


def classify_stockout_risk(
    usable_stock: int,
    safety_stock: int,
    reorder_point: float,
    days_of_stock: Optional[float],
    supplier_lead_time_days: int,
) -> RiskLevel:
    """Classify stockout risk into deterministic clinical tiers."""
    if usable_stock <= 0:
        return "CRITICAL"
    if days_of_stock is None:
        # Zero historical demand
        return "LOW" if usable_stock >= safety_stock else "MEDIUM"
    if days_of_stock <= max(3.0, supplier_lead_time_days * 0.5) or usable_stock < safety_stock:
        return "CRITICAL"
    if days_of_stock <= supplier_lead_time_days or usable_stock <= reorder_point:
        return "HIGH"
    if days_of_stock <= supplier_lead_time_days + 14:
        return "MEDIUM"
    if days_of_stock > 120:
        return "OVERSTOCK"
    return "LOW"


def build_stockout_prediction(
    facility_id: str,
    facility_name: str,
    medicine_id: str,
    medicine_name: str,
    sku_code: str,
    usable_stock: int,
    reserved_stock: int,
    configured_safety_stock: int,
    supplier_lead_time_days: int,
    consumption_history: List[Tuple[date, int]],
    reference_date: Optional[date] = None,
) -> StockoutPrediction:
    """Compute complete stockout prediction and chart series for a facility-medicine pair."""
    today = reference_date or date.today()
    sorted_history = sorted(consumption_history, key=lambda x: x[0])
    quantities = [q for _, q in sorted_history]

    forecast_daily, std_dev, cv = compute_demand_forecast(quantities)

    # Dynamic statistical safety stock floored by facility's configured minimum safety stock
    statistical_ss = math.ceil(1.65 * std_dev * math.sqrt(max(1, supplier_lead_time_days)))
    effective_safety_stock = max(configured_safety_stock, statistical_ss)

    reorder_point = round((forecast_daily * supplier_lead_time_days) + effective_safety_stock, 2)

    if forecast_daily > 0:
        days_of_stock = round(usable_stock / forecast_daily, 1)
        predicted_date = today + timedelta(days=int(math.floor(days_of_stock)))
    else:
        days_of_stock = None
        predicted_date = None

    risk_level = classify_stockout_risk(
        usable_stock=usable_stock,
        safety_stock=effective_safety_stock,
        reorder_point=reorder_point,
        days_of_stock=days_of_stock,
        supplier_lead_time_days=supplier_lead_time_days,
    )

    if forecast_daily == 0:
        explanation = (
            f"No recorded consumption in history. Usable stock is {usable_stock} units "
            f"(safety threshold {effective_safety_stock} units)."
        )
    else:
        explanation = (
            f"At a forecast demand of {forecast_daily:.1f} units/day (σ={std_dev:.1f}), "
            f"{usable_stock} usable units provide {days_of_stock:.1f} days of coverage. "
            f"Reorder point is {reorder_point:.0f} units (lead time {supplier_lead_time_days}d + "
            f"safety stock {effective_safety_stock} units)."
        )

    # Last 30 days historical + 14 days projected stock trajectory
    recent_hist = sorted_history[-30:]
    historical_series: List[Dict[str, Any]] = [
        {"date": d.isoformat(), "consumption": q} for d, q in recent_hist
    ]

    projected_series: List[Dict[str, Any]] = []
    projected_stock = float(usable_stock)
    for offset in range(1, 15):
        proj_date = today + timedelta(days=offset)
        projected_stock = max(0.0, projected_stock - forecast_daily)
        projected_series.append(
            {
                "date": proj_date.isoformat(),
                "projected_stock": round(projected_stock, 1),
                "projected_demand": forecast_daily,
                "safety_stock": effective_safety_stock,
            }
        )

    return StockoutPrediction(
        facility_id=facility_id,
        facility_name=facility_name,
        medicine_id=medicine_id,
        medicine_name=medicine_name,
        sku_code=sku_code,
        usable_stock=usable_stock,
        reserved_stock=reserved_stock,
        safety_stock=effective_safety_stock,
        forecast_daily_demand=forecast_daily,
        demand_std_dev=std_dev,
        demand_cv=cv,
        supplier_lead_time_days=supplier_lead_time_days,
        reorder_point=reorder_point,
        days_of_stock=days_of_stock,
        predicted_stockout_date=predicted_date,
        risk_level=risk_level,
        explanation=explanation,
        historical_series=historical_series,
        projected_series=projected_series,
    )
