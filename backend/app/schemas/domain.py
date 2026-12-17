"""Typed Pydantic contracts for ZeroOut."""

from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


RiskLevel = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "OVERSTOCK"]
TransferStatus = Literal["PROPOSED", "APPROVED", "IN_TRANSIT", "COMPLETED", "REJECTED", "CANCELLED"]


class StockoutPrediction(BaseModel):
    facility_id: str
    facility_name: str
    medicine_id: str
    medicine_name: str
    sku_code: str
    usable_stock: int
    reserved_stock: int
    safety_stock: int
    forecast_daily_demand: float
    demand_std_dev: float
    demand_cv: float
    supplier_lead_time_days: int
    reorder_point: float
    days_of_stock: Optional[float]
    predicted_stockout_date: Optional[date]
    risk_level: RiskLevel
    explanation: str
    historical_series: List[Dict[str, Any]] = Field(default_factory=list)
    projected_series: List[Dict[str, Any]] = Field(default_factory=list)


class ExpiryAnalysisItem(BaseModel):
    batch_id: str
    batch_number: str
    facility_id: str
    facility_name: str
    medicine_id: str
    medicine_name: str
    sku_code: str
    quantity_on_hand: int
    reserved_quantity: int
    usable_quantity: int
    unit_cost_usd: float
    manufactured_date: date
    expiry_date: date
    days_until_expiry: int
    fefo_rank: int
    forecast_daily_demand: float
    expected_consumption_before_expiry: float
    potential_wastage_units: int
    potential_wastage_value_usd: float
    redistributable_units: int
    expiry_status: Literal["EXPIRED", "CRITICAL_EXPIRY", "NEAR_EXPIRY", "SAFE"]


class RedistributionProposalItem(BaseModel):
    proposal_key: str
    source_facility_id: str
    source_facility_name: str
    destination_facility_id: str
    destination_facility_name: str
    medicine_id: str
    medicine_name: str
    sku_code: str
    batch_id: str
    batch_number: str
    batch_expiry_date: date
    quantity: int
    donor_usable_before: int
    donor_usable_after: int
    donor_safety_stock: int
    recipient_days_before: Optional[float]
    recipient_days_after: Optional[float]
    distance_km: float
    estimated_transit_hours: float
    priority: Literal["CRITICAL", "HIGH", "NORMAL"]
    score: float
    justification: str


class ProcurementRecommendation(BaseModel):
    facility_id: str
    facility_name: str
    medicine_id: str
    medicine_name: str
    sku_code: str
    supplier_id: Optional[str]
    supplier_name: str
    supplier_lead_time_days: int
    usable_stock: int
    open_po_quantity: int
    pending_incoming_transfer_qty: int
    feasible_redistribution_qty: int
    forecast_daily_demand: float
    safety_stock: int
    reorder_point: float
    target_stock_level: int
    recommended_order_qty: int
    unit_cost_usd: float
    estimated_cost_usd: float
    recommended_order_date: date
    avoided_purchase_qty: int
    rationale: str


class InventoryAdjustmentRequest(BaseModel):
    batch_id: str
    quantity_delta: int
    movement_type: Literal[
        "RECEIPT", "DISPENSE", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "DISPOSAL", "EXPIRY_WRITEOFF"
    ]
    reason: str = Field(min_length=3, max_length=300)


class CreateTransferRequest(BaseModel):
    source_facility_id: str
    destination_facility_id: str
    medicine_id: str
    batch_id: str
    quantity: int = Field(gt=0)
    priority: Literal["CRITICAL", "HIGH", "NORMAL"] = "HIGH"
    distance_km: float = Field(ge=0)
    estimated_transit_hours: float = Field(ge=0)
    justification: str = Field(min_length=5, max_length=500)


class TransferActionRequest(BaseModel):
    action: Literal["APPROVE", "DISPATCH", "COMPLETE", "REJECT", "CANCEL"]
    notes: Optional[str] = None


class CreatePurchaseOrderRequest(BaseModel):
    facility_id: str
    supplier_id: str
    medicine_id: str
    quantity_ordered: int = Field(gt=0)
    unit_cost_usd: float = Field(ge=0)
    expected_delivery_date: Optional[date] = None
    notes: Optional[str] = None


class WhatIfSimulationRequest(BaseModel):
    facility_id: Optional[str] = None
    medicine_id: Optional[str] = None
    demand_multiplier: float = Field(default=1.0, ge=0.1, le=5.0)
    stock_adjustment_pct: float = Field(default=0.0, ge=-90.0, le=300.0)
    lead_time_delta_days: int = Field(default=0, ge=-10, le=45)
    transit_delay_hours: float = Field(default=0.0, ge=0.0, le=120.0)


class AssistantQueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    facility_id: Optional[str] = None
    medicine_id: Optional[str] = None
    language: str = Field(default="en", max_length=40)


class ColdChainTelemetryRequest(BaseModel):
    facility_id: str
    sensor_id: str = Field(default="FRIDGE-UNIT-01", min_length=2, max_length=60)
    temperature_c: float = Field(ge=-30.0, le=50.0)
    duration_minutes: int = Field(default=30, ge=1, le=1440)


class ReceiveBatchRequest(BaseModel):
    facility_id: str
    medicine_id: str
    batch_number: str = Field(min_length=2, max_length=64)
    manufactured_date: date
    expiry_date: date
    quantity: int = Field(gt=0, le=100000)
    barcode_raw: Optional[str] = None
    notes: Optional[str] = None


class ImportPreviewRequest(BaseModel):
    facility_id: str
    filename: str = Field(min_length=5, max_length=255)
    file_content_base64: str = Field(min_length=4)
    column_mapping: Optional[Dict[str, str]] = None


class ImportConfirmRequest(BaseModel):
    facility_id: str
    filename: str = Field(min_length=5, max_length=255)
    file_content_base64: str = Field(min_length=4)
    column_mapping: Optional[Dict[str, str]] = None
    allow_partial: bool = False


class ReceivePurchaseOrderRequest(BaseModel):
    quantity_received: int = Field(gt=0, le=100000)
    batch_number: str = Field(min_length=2, max_length=64)
    manufactured_date: date
    expiry_date: date
    bin_location: Optional[str] = Field(default=None, max_length=64)
    discrepancy_notes: Optional[str] = Field(default=None, max_length=300)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class RecallBatchRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=300)


class ColdChainLoggerImportRequest(BaseModel):
    facility_id: str
    sensor_id: str = Field(default="LOGGER-01", min_length=2, max_length=64)
    filename: str = Field(min_length=5, max_length=255)
    file_content_base64: str = Field(min_length=4)
