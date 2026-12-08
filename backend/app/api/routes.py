"""Unified FastAPI v1 REST routes for ZeroOut."""

from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings, get_supabase_admin
from app.core.database import invalidate_snapshot_cache, load_supply_chain_snapshot, write_audit_log
from app.core.security import (
    CurrentUser,
    assert_facility_write_access,
    get_current_user,
    require_roles,
)
from app.engines.assistant import answer_decision_query
from app.engines.barcode import parse_gs1_barcode
from app.engines.cold_chain import evaluate_cold_chain_reading
from app.engines.expiry import analyze_facility_medicine_batches
from app.engines.forecasting import build_stockout_prediction
from app.engines.network_intelligence import compute_network_interventions
from app.engines.procurement import compute_procurement_plan
from app.engines.redistribution import optimize_redistribution
from app.engines.simulator import run_what_if_simulation
from app.schemas.domain import (
    AssistantQueryRequest,
    ColdChainTelemetryRequest,
    CreatePurchaseOrderRequest,
    CreateTransferRequest,
    InventoryAdjustmentRequest,
    ReceiveBatchRequest,
    StockoutPrediction,
    TransferActionRequest,
    WhatIfSimulationRequest,
)

router = APIRouter(prefix="/api/v1")


def _compute_all_predictions(snapshot: Dict[str, Any]) -> List[StockoutPrediction]:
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


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)):
    """Service health and Supabase connection readiness."""
    connected = False
    db_error = None
    if settings.is_supabase_configured:
        try:
            client = get_supabase_admin()
            assert client is not None
            client.table("facilities").select("id").limit(1).execute()
            connected = True
        except Exception as exc:
            db_error = str(exc)

    return {
        "status": "ok",
        "service": "ZeroOut",
        "supabase_configured": settings.is_supabase_configured,
        "supabase_connected": connected,
        "llm_configured": bool(settings.llm_api_key),
        "error": db_error,
    }


@router.get("/me")
def get_me(user: CurrentUser = Depends(get_current_user)):
    """Return authenticated user profile and permissions."""
    return user


@router.get("/command-centre")
def get_command_centre(user: CurrentUser = Depends(get_current_user)):
    """Aggregate live operational metrics from actual database records."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    predictions = _compute_all_predictions(snapshot)

    forecast_by_pair = {(p.facility_id, p.medicine_id): p.forecast_daily_demand for p in predictions}
    facility_names = {fid: f["name"] for fid, f in snapshot["facilities_by_id"].items()}
    expiry_items = analyze_facility_medicine_batches(
        batches=snapshot["batches"],
        facility_names=facility_names,
        medicine_info=snapshot["medicines_by_id"],
        forecast_by_pair=forecast_by_pair,
    )
    proposals = optimize_redistribution(
        predictions=predictions,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
    )
    procurement = compute_procurement_plan(
        predictions=predictions,
        redistribution_proposals=proposals,
        medicines_by_id=snapshot["medicines_by_id"],
        suppliers_by_id=snapshot["suppliers_by_id"],
        open_po_qty_by_pair=snapshot["open_po_qty_by_pair"],
        pending_transfer_in_by_pair=snapshot["pending_transfer_in_by_pair"],
    )

    total_usable = sum(snapshot["usable_by_pair"].values())
    critical_predictions = [p for p in predictions if p.risk_level == "CRITICAL"]
    high_predictions = [p for p in predictions if p.risk_level == "HIGH"]
    approaching_expiry = [e for e in expiry_items if e.expiry_status in ("CRITICAL_EXPIRY", "NEAR_EXPIRY")]
    wastage_value = round(sum(e.potential_wastage_value_usd for e in expiry_items), 2)
    wastage_units = sum(e.potential_wastage_units for e in expiry_items)
    pending_db_transfers = [t for t in snapshot["transfers"] if t["status"] in ("PROPOSED", "APPROVED", "IN_TRANSIT")]
    active_proc = [r for r in procurement if r.recommended_order_qty > 0]

    # Facility comparison summary
    facility_comparison = []
    for f in snapshot["facilities"]:
        fid = str(f["id"])
        f_preds = [p for p in predictions if p.facility_id == fid]
        f_crit = sum(1 for p in f_preds if p.risk_level == "CRITICAL")
        f_high = sum(1 for p in f_preds if p.risk_level == "HIGH")
        f_stock = sum(p.usable_stock for p in f_preds)
        f_exp = sum(1 for e in approaching_expiry if e.facility_id == fid)
        facility_comparison.append(
            {
                "facility_id": fid,
                "name": f["name"],
                "code": f["code"],
                "facility_type": f["facility_type"],
                "district": f["district"],
                "latitude": f["latitude"],
                "longitude": f["longitude"],
                "is_simulated_coords": f.get("is_simulated_coords", True),
                "total_usable_stock": f_stock,
                "critical_skus": f_crit,
                "high_risk_skus": f_high,
                "approaching_expiry_batches": f_exp,
                "health_status": "CRITICAL" if f_crit > 0 else ("AT_RISK" if f_high > 0 else "HEALTHY"),
            }
        )

    return {
        "kpis": {
            "connected_facilities": len(snapshot["facilities"]),
            "total_medicine_skus": len(snapshot["medicines"]),
            "total_available_inventory": total_usable,
            "critical_stockouts": len(critical_predictions),
            "high_risk_stockouts": len(high_predictions),
            "approaching_expiry_batches": len(approaching_expiry),
            "pending_redistribution_proposals": len(proposals) + len(pending_db_transfers),
            "procurement_requirements_count": len(active_proc),
            "procurement_estimated_cost_usd": round(sum(r.estimated_cost_usd for r in active_proc), 2),
            "potential_wastage_units": wastage_units,
            "potential_wastage_value_usd": wastage_value,
        },
        "facility_comparison": facility_comparison,
        "top_risks": [p.model_dump(mode="json") for p in sorted(critical_predictions + high_predictions, key=lambda x: x.days_of_stock or 0)[:10]],
        "top_proposals": [p.model_dump(mode="json") for p in proposals[:6]],
        "alerts": [a for a in snapshot["alerts"] if not a.get("is_resolved")][:15],
    }


@router.get("/predictions")
def get_predictions(
    facility_id: Optional[str] = Query(None),
    risk_level: Optional[str] = Query(None),
    user: CurrentUser = Depends(get_current_user),
):
    """Return predictive stockout intelligence for all or filtered facility-medicine pairs."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = _compute_all_predictions(snapshot)
    if facility_id:
        preds = [p for p in preds if p.facility_id == facility_id]
    if risk_level:
        preds = [p for p in preds if p.risk_level == risk_level]
    preds.sort(key=lambda p: (0 if p.risk_level == "CRITICAL" else 1 if p.risk_level == "HIGH" else 2, p.days_of_stock or 9999))
    return [p.model_dump(mode="json") for p in preds]


@router.get("/expiry-intelligence")
def get_expiry_intelligence(
    facility_id: Optional[str] = Query(None),
    near_expiry_days: int = Query(90, ge=7, le=365),
    user: CurrentUser = Depends(get_current_user),
):
    """Return batch-level FEFO expiry and wastage analysis."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = _compute_all_predictions(snapshot)
    forecast_by_pair = {(p.facility_id, p.medicine_id): p.forecast_daily_demand for p in preds}
    facility_names = {fid: f["name"] for fid, f in snapshot["facilities_by_id"].items()}

    items = analyze_facility_medicine_batches(
        batches=snapshot["batches"],
        facility_names=facility_names,
        medicine_info=snapshot["medicines_by_id"],
        forecast_by_pair=forecast_by_pair,
        near_expiry_days=near_expiry_days,
    )
    if facility_id:
        items = [i for i in items if i.facility_id == facility_id]
    return [i.model_dump(mode="json") for i in items]


@router.post("/inventory/adjust")
def adjust_inventory(
    req: InventoryAdjustmentRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Adjust batch inventory atomically via PostgreSQL RPC with facility-level authorization."""
    client = get_supabase_admin()
    assert client is not None

    batch_res = client.table("medicine_batches").select("id, facility_id").eq("id", req.batch_id).limit(1).execute()
    if not batch_res.data:
        raise HTTPException(status_code=404, detail="Medicine batch not found.")

    assert_facility_write_access(user, batch_res.data[0]["facility_id"])

    try:
        rpc_res = client.rpc(
            "adjust_batch_inventory",
            {
                "p_batch_id": req.batch_id,
                "p_quantity_delta": req.quantity_delta,
                "p_movement_type": req.movement_type,
                "p_reason": req.reason,
                "p_actor_id": user.user_id,
            },
        ).execute()
        invalidate_snapshot_cache()
        return rpc_res.data
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/network-intelligence")
def get_network_intelligence(user: CurrentUser = Depends(get_current_user)):
    """Unified Network Intelligence Engine: ranked interventions, counterfactuals, and cascading risks."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = _compute_all_predictions(snapshot)
    forecast_by_pair = {(p.facility_id, p.medicine_id): p.forecast_daily_demand for p in preds}
    facility_names = {fid: f["name"] for fid, f in snapshot["facilities_by_id"].items()}
    expiry_items = analyze_facility_medicine_batches(
        batches=snapshot["batches"],
        facility_names=facility_names,
        medicine_info=snapshot["medicines_by_id"],
        forecast_by_pair=forecast_by_pair,
    )
    return compute_network_interventions(
        predictions=preds,
        expiry_items=expiry_items,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
        medicines_by_id=snapshot["medicines_by_id"],
        suppliers_by_id=snapshot["suppliers_by_id"],
    )


@router.get("/redistribution/proposals")
def get_redistribution_proposals(user: CurrentUser = Depends(get_current_user)):
    """Compute optimal constraint-based redistribution proposals."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = _compute_all_predictions(snapshot)
    proposals = optimize_redistribution(
        predictions=preds,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
    )
    return [p.model_dump(mode="json") for p in proposals]


@router.post("/transfers", status_code=status.HTTP_201_CREATED)
def create_transfer_proposal(
    req: CreateTransferRequest,
    user: CurrentUser = Depends(require_roles("regional_coordinator", "supply_admin", "facility_manager")),
):
    """Persist a PROPOSED stock transfer without mutating physical inventory."""
    client = get_supabase_admin()
    assert client is not None

    if req.source_facility_id == req.destination_facility_id:
        raise HTTPException(status_code=400, detail="Source and destination facilities must differ.")

    batch_res = (
        client.table("medicine_batches")
        .select("*")
        .eq("id", req.batch_id)
        .eq("facility_id", req.source_facility_id)
        .limit(1)
        .execute()
    )
    if not batch_res.data:
        raise HTTPException(status_code=404, detail="Source batch not found at donor facility.")

    batch = batch_res.data[0]
    usable_batch = int(batch["quantity_on_hand"]) - int(batch.get("reserved_quantity", 0))
    if req.quantity > usable_batch:
        raise HTTPException(status_code=400, detail=f"Requested {req.quantity} exceeds usable batch stock ({usable_batch}).")

    # Verify donor safety stock constraint before creating proposal
    snapshot = load_supply_chain_snapshot(client)
    donor_usable_total = snapshot["usable_by_pair"].get((req.source_facility_id, req.medicine_id), 0)
    inv_row = next(
        (
            r
            for r in snapshot["inventory_rows"]
            if str(r["facility_id"]) == req.source_facility_id and str(r["medicine_id"]) == req.medicine_id
        ),
        None,
    )
    safety_stock = int(inv_row["safety_stock"]) if inv_row else 0
    if donor_usable_total - req.quantity < safety_stock:
        raise HTTPException(
            status_code=400,
            detail=f"Transfer violates donor safety stock ({donor_usable_total - req.quantity} < {safety_stock}).",
        )

    transfer_id = str(uuid4())
    transfer_number = f"TRF-{date.today().strftime('%Y%m%d')}-{transfer_id[:6].upper()}"

    client.table("stock_transfers").insert(
        {
            "id": transfer_id,
            "transfer_number": transfer_number,
            "source_facility_id": req.source_facility_id,
            "destination_facility_id": req.destination_facility_id,
            "status": "PROPOSED",
            "priority": req.priority,
            "estimated_transit_hours": req.estimated_transit_hours,
            "distance_km": req.distance_km,
            "justification": req.justification,
            "proposed_by": user.user_id,
        }
    ).execute()

    client.table("transfer_items").insert(
        {
            "id": str(uuid4()),
            "transfer_id": transfer_id,
            "medicine_id": req.medicine_id,
            "batch_id": req.batch_id,
            "quantity": req.quantity,
            "unit_cost_usd": float(batch.get("unit_cost_usd", 1.0)),
        }
    ).execute()

    write_audit_log(
        client=client,
        actor_id=user.user_id,
        actor_role=user.role,
        facility_id=req.source_facility_id,
        action="TRANSFER_PROPOSED",
        entity_type="stock_transfers",
        entity_id=transfer_id,
        details={"transfer_number": transfer_number, "quantity": req.quantity},
    )
    invalidate_snapshot_cache()
    return {"id": transfer_id, "transfer_number": transfer_number, "status": "PROPOSED"}


@router.post("/transfers/{transfer_id}/action")
def transition_transfer(
    transfer_id: str,
    req: TransferActionRequest,
    user: CurrentUser = Depends(require_roles("regional_coordinator", "supply_admin", "facility_manager")),
):
    """Approve, dispatch, complete (atomic RPC), reject, or cancel a stock transfer."""
    client = get_supabase_admin()
    assert client is not None

    tr_res = client.table("stock_transfers").select("*").eq("id", transfer_id).limit(1).execute()
    if not tr_res.data:
        raise HTTPException(status_code=404, detail="Transfer not found.")
    tr = tr_res.data[0]

    if req.action in ("APPROVE", "REJECT") and user.role not in ("regional_coordinator", "supply_admin"):
        raise HTTPException(status_code=403, detail="Only Regional Coordinators or Supply Admins can approve/reject transfers.")

    if req.action == "COMPLETE":
        if tr["status"] not in ("APPROVED", "IN_TRANSIT"):
            raise HTTPException(status_code=400, detail=f"Cannot complete transfer from status {tr['status']}.")
        try:
            res = client.rpc("execute_stock_transfer", {"p_transfer_id": transfer_id, "p_actor_id": user.user_id}).execute()
            invalidate_snapshot_cache()
            return res.data
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    status_map = {
        "APPROVE": ("APPROVED", {"approved_by": user.user_id}),
        "DISPATCH": ("IN_TRANSIT", {"dispatched_at": datetime.now(timezone.utc).isoformat()}),
        "REJECT": ("REJECTED", {}),
        "CANCEL": ("CANCELLED", {}),
    }
    new_status, extra = status_map[req.action]
    client.table("stock_transfers").update({"status": new_status, **extra}).eq("id", transfer_id).execute()

    write_audit_log(
        client=client,
        actor_id=user.user_id,
        actor_role=user.role,
        facility_id=tr["source_facility_id"],
        action=f"TRANSFER_{new_status}",
        entity_type="stock_transfers",
        entity_id=transfer_id,
        details={"notes": req.notes or ""},
    )
    invalidate_snapshot_cache()
    return {"id": transfer_id, "status": new_status}


@router.get("/procurement/plan")
def get_procurement_plan(user: CurrentUser = Depends(get_current_user)):
    """Compute intelligent procurement recommendations netted against redistribution."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = _compute_all_predictions(snapshot)
    proposals = optimize_redistribution(
        predictions=preds,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
    )
    plan = compute_procurement_plan(
        predictions=preds,
        redistribution_proposals=proposals,
        medicines_by_id=snapshot["medicines_by_id"],
        suppliers_by_id=snapshot["suppliers_by_id"],
        open_po_qty_by_pair=snapshot["open_po_qty_by_pair"],
        pending_transfer_in_by_pair=snapshot["pending_transfer_in_by_pair"],
    )
    return [r.model_dump(mode="json") for r in plan]


@router.post("/purchase-orders", status_code=status.HTTP_201_CREATED)
def create_purchase_order(
    req: CreatePurchaseOrderRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Create a purchase order for a facility."""
    assert_facility_write_access(user, req.facility_id)
    client = get_supabase_admin()
    assert client is not None

    po_id = str(uuid4())
    po_number = f"PO-{date.today().strftime('%Y%m%d')}-{po_id[:6].upper()}"
    client.table("purchase_orders").insert(
        {
            "id": po_id,
            "po_number": po_number,
            "facility_id": req.facility_id,
            "supplier_id": req.supplier_id,
            "medicine_id": req.medicine_id,
            "quantity_ordered": req.quantity_ordered,
            "unit_cost_usd": req.unit_cost_usd,
            "status": "SUBMITTED",
            "expected_delivery_date": req.expected_delivery_date.isoformat() if req.expected_delivery_date else None,
            "notes": req.notes,
            "created_by": user.user_id,
        }
    ).execute()

    write_audit_log(
        client=client,
        actor_id=user.user_id,
        actor_role=user.role,
        facility_id=req.facility_id,
        action="PO_CREATED",
        entity_type="purchase_orders",
        entity_id=po_id,
        details={"po_number": po_number, "quantity": req.quantity_ordered},
    )
    invalidate_snapshot_cache()
    return {"id": po_id, "po_number": po_number, "status": "SUBMITTED"}


@router.post("/simulator/run")
def run_simulation(
    req: WhatIfSimulationRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Run non-mutating What-If scenario simulation."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    return run_what_if_simulation(
        req=req,
        facilities_by_id=snapshot["facilities_by_id"],
        medicines_by_id=snapshot["medicines_by_id"],
        suppliers_by_id=snapshot["suppliers_by_id"],
        inventory_rows=snapshot["inventory_rows"],
        batches=snapshot["batches"],
        consumption_by_pair=snapshot["consumption_by_pair"],
        open_po_qty_by_pair=snapshot["open_po_qty_by_pair"],
        pending_transfer_in_by_pair=snapshot["pending_transfer_in_by_pair"],
    )


@router.post("/assistant/query")
async def query_ai_assistant(
    req: AssistantQueryRequest,
    user: CurrentUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    """Answer supply-chain questions using deterministic calculations + optional LLM."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = _compute_all_predictions(snapshot)
    if req.facility_id:
        preds = [p for p in preds if p.facility_id == req.facility_id]
    if req.medicine_id:
        preds = [p for p in preds if p.medicine_id == req.medicine_id]

    forecast_by_pair = {(p.facility_id, p.medicine_id): p.forecast_daily_demand for p in preds}
    facility_names = {fid: f["name"] for fid, f in snapshot["facilities_by_id"].items()}
    expiry_items = analyze_facility_medicine_batches(
        batches=snapshot["batches"],
        facility_names=facility_names,
        medicine_info=snapshot["medicines_by_id"],
        forecast_by_pair=forecast_by_pair,
    )
    proposals = optimize_redistribution(
        predictions=preds,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
    )
    procurement = compute_procurement_plan(
        predictions=preds,
        redistribution_proposals=proposals,
        medicines_by_id=snapshot["medicines_by_id"],
        suppliers_by_id=snapshot["suppliers_by_id"],
        open_po_qty_by_pair=snapshot["open_po_qty_by_pair"],
        pending_transfer_in_by_pair=snapshot["pending_transfer_in_by_pair"],
    )

    return await answer_decision_query(
        question=req.question,
        predictions=preds,
        expiry_items=expiry_items,
        proposals=proposals,
        procurement=procurement,
        settings=settings,
    )


@router.get("/cold-chain/status")
def get_cold_chain_status(user: CurrentUser = Depends(get_current_user)):
    """Return all cold-chain medicine batches and active quarantine/excursion status."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    cold_med_ids = {
        str(m["id"]) for m in snapshot["medicines"] if m.get("requires_cold_chain")
    }
    cold_batches = []
    for b in snapshot["batches"]:
        mid = str(b["medicine_id"])
        if mid not in cold_med_ids:
            continue
        med = snapshot["medicines_by_id"].get(mid, {})
        fac = snapshot["facilities_by_id"].get(str(b["facility_id"]), {})
        cold_batches.append(
            {
                "batch_id": str(b["id"]),
                "batch_number": b["batch_number"],
                "facility_id": str(b["facility_id"]),
                "facility_name": fac.get("name", ""),
                "medicine_id": mid,
                "medicine_name": med.get("name", ""),
                "sku_code": med.get("sku_code", ""),
                "quantity_on_hand": int(b["quantity_on_hand"]),
                "expiry_date": str(b["expiry_date"]),
                "status": b["status"],
            }
        )
    cold_batches.sort(key=lambda x: (0 if x["status"] == "QUARANTINED" else 1, x["expiry_date"]))
    return {
        "safe_range_c": "2.0–8.0°C",
        "cold_chain_medicines_count": len(cold_med_ids),
        "quarantined_count": sum(1 for x in cold_batches if x["status"] == "QUARANTINED"),
        "batches": cold_batches,
        "facilities": [
            {"id": str(f["id"]), "name": f["name"]} for f in snapshot["facilities"]
        ],
    }


@router.post("/cold-chain/telemetry")
def ingest_cold_chain_telemetry(
    req: ColdChainTelemetryRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Ingest IoT fridge temperature telemetry, quarantine on excursion, and propose replacements."""
    assert_facility_write_access(user, req.facility_id)
    client = get_supabase_admin()
    assert client is not None

    snapshot = load_supply_chain_snapshot(client, force_refresh=True)
    fac = snapshot["facilities_by_id"].get(req.facility_id)
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found.")

    result = evaluate_cold_chain_reading(
        facility_id=req.facility_id,
        facility_name=fac["name"],
        temperature_c=req.temperature_c,
        duration_minutes=req.duration_minutes,
        sensor_id=req.sensor_id,
        batches=snapshot["batches"],
        medicines_by_id=snapshot["medicines_by_id"],
        facilities_by_id=snapshot["facilities_by_id"],
    )

    if result["is_excursion"]:
        for qb in result["quarantined_batches"]:
            client.table("medicine_batches").update({"status": "QUARANTINED"}).eq(
                "id", qb["batch_id"]
            ).execute()

        client.table("alerts").insert(
            {
                "id": str(uuid4()),
                "facility_id": req.facility_id,
                "alert_type": "EXPIRY_WARNING",
                "severity": "CRITICAL",
                "title": f"Cold-Chain {result['excursion_type']} ({req.temperature_c:.1f}°C)",
                "message": result["message"],
            }
        ).execute()

        write_audit_log(
            client=client,
            actor_id=user.user_id,
            actor_role=user.role,
            facility_id=req.facility_id,
            action="COLD_CHAIN_EXCURSION",
            entity_type="medicine_batches",
            entity_id=req.sensor_id,
            details={
                "temperature_c": req.temperature_c,
                "duration_minutes": req.duration_minutes,
                "quarantined_count": len(result["quarantined_batches"]),
            },
        )
        invalidate_snapshot_cache()

    return result


@router.post("/inventory/receive-batch", status_code=status.HTTP_201_CREATED)
def receive_batch_via_barcode(
    req: ReceiveBatchRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Receive or increment a medicine batch at a PHC/hospital receiving dock (GS1 / EAN-13)."""
    assert_facility_write_access(user, req.facility_id)
    if req.expiry_date <= req.manufactured_date:
        raise HTTPException(status_code=400, detail="Expiry date must be after manufactured date.")

    client = get_supabase_admin()
    assert client is not None

    med_res = (
        client.table("medicines")
        .select("id, name, unit_cost_usd, default_supplier_id")
        .eq("id", req.medicine_id)
        .limit(1)
        .execute()
    )
    if not med_res.data:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    med = med_res.data[0]

    existing = (
        client.table("medicine_batches")
        .select("id, quantity_on_hand")
        .eq("facility_id", req.facility_id)
        .eq("medicine_id", req.medicine_id)
        .eq("batch_number", req.batch_number)
        .limit(1)
        .execute()
    )

    if existing.data:
        batch_id = str(existing.data[0]["id"])
        new_qty = int(existing.data[0]["quantity_on_hand"]) + req.quantity
        client.table("medicine_batches").update(
            {
                "quantity_on_hand": new_qty,
                "status": "ACTIVE",
                "expiry_date": req.expiry_date.isoformat(),
            }
        ).eq("id", batch_id).execute()
    else:
        batch_id = str(uuid4())
        new_qty = req.quantity
        client.table("medicine_batches").insert(
            {
                "id": batch_id,
                "facility_id": req.facility_id,
                "medicine_id": req.medicine_id,
                "supplier_id": med.get("default_supplier_id"),
                "batch_number": req.batch_number,
                "manufactured_date": req.manufactured_date.isoformat(),
                "expiry_date": req.expiry_date.isoformat(),
                "initial_quantity": req.quantity,
                "quantity_on_hand": req.quantity,
                "reserved_quantity": 0,
                "unit_cost_usd": float(med.get("unit_cost_usd", 1.0)),
                "status": "ACTIVE",
            }
        ).execute()

    parsed_barcode = parse_gs1_barcode(req.barcode_raw) if req.barcode_raw else None
    client.table("inventory_movements").insert(
        {
            "id": str(uuid4()),
            "facility_id": req.facility_id,
            "medicine_id": req.medicine_id,
            "batch_id": batch_id,
            "movement_type": "RECEIPT",
            "quantity_delta": req.quantity,
            "balance_after": new_qty,
            "reference_type": "BARCODE_DOCK_RECEIPT",
            "reason": req.notes or f"Dock barcode receipt ({req.batch_number})",
            "performed_by": user.user_id,
        }
    ).execute()

    write_audit_log(
        client=client,
        actor_id=user.user_id,
        actor_role=user.role,
        facility_id=req.facility_id,
        action="BATCH_RECEIVED_BARCODE",
        entity_type="medicine_batches",
        entity_id=batch_id,
        details={
            "batch_number": req.batch_number,
            "quantity": req.quantity,
            "expiry_date": req.expiry_date.isoformat(),
            "barcode_parsed": parsed_barcode,
        },
    )
    invalidate_snapshot_cache()

    return {
        "batch_id": batch_id,
        "batch_number": req.batch_number,
        "medicine_name": med["name"],
        "new_quantity_on_hand": new_qty,
    }
