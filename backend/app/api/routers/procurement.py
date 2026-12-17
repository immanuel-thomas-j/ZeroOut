"""Procurement planning and purchase order creation routes."""

from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import compute_all_predictions
from app.core.config import require_supabase_admin
from app.core.database import invalidate_snapshot_cache, load_supply_chain_snapshot, write_audit_log
from app.core.security import CurrentUser, assert_facility_write_access, get_current_user
from app.engines.procurement import compute_procurement_plan
from app.engines.redistribution import optimize_redistribution
from app.schemas.domain import CreatePurchaseOrderRequest, ReceivePurchaseOrderRequest

router = APIRouter()


@router.get("/procurement/plan")
def get_procurement_plan(user: CurrentUser = Depends(get_current_user)):
    """Compute intelligent procurement recommendations netted against redistribution."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    preds = compute_all_predictions(snapshot)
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
    client = require_supabase_admin()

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
            "expected_delivery_date": (
                req.expected_delivery_date.isoformat() if req.expected_delivery_date else None
            ),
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


@router.get("/purchase-orders")
def list_purchase_orders(user: CurrentUser = Depends(get_current_user)):
    """List purchase orders with expected vs received quantities and backorder balance."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    pos = snapshot["purchase_orders"]
    if user.role == "facility_manager" and user.facility_id:
        pos = [p for p in pos if str(p["facility_id"]) == user.facility_id]

    enriched = []
    for p in pos:
        ordered = int(p.get("quantity_ordered", 0))
        received = int(p.get("quantity_received", 0))
        fac = snapshot["facilities_by_id"].get(str(p.get("facility_id")), {})
        med = snapshot["medicines_by_id"].get(str(p.get("medicine_id")), {})
        sup = snapshot["suppliers_by_id"].get(str(p.get("supplier_id")), {})
        enriched.append(
            {
                **p,
                "facility_name": fac.get("name", ""),
                "medicine_name": med.get("name", ""),
                "sku_code": med.get("sku_code", ""),
                "supplier_name": sup.get("name", ""),
                "remaining_qty": max(0, ordered - received),
            }
        )
    enriched.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
    return enriched


@router.post("/purchase-orders/{po_id}/receive")
def receive_purchase_order(
    po_id: str,
    req: ReceivePurchaseOrderRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Receive partial or full delivery against a PO atomically via PostgreSQL RPC."""
    if req.expiry_date <= req.manufactured_date:
        raise HTTPException(status_code=400, detail="Expiry date must be after manufactured date.")

    client = require_supabase_admin()
    po_res = (
        client.table("purchase_orders")
        .select("id, facility_id")
        .eq("id", po_id)
        .limit(1)
        .execute()
    )
    if not po_res.data:
        raise HTTPException(status_code=404, detail="Purchase order not found.")

    assert_facility_write_access(user, po_res.data[0]["facility_id"])

    try:
        rpc_res = client.rpc(
            "receive_purchase_order_atomic",
            {
                "p_po_id": po_id,
                "p_quantity_received": req.quantity_received,
                "p_batch_number": req.batch_number,
                "p_manufactured_date": req.manufactured_date.isoformat(),
                "p_expiry_date": req.expiry_date.isoformat(),
                "p_bin_location": req.bin_location,
                "p_discrepancy_notes": req.discrepancy_notes,
                "p_actor_id": user.user_id,
                "p_idempotency_key": req.idempotency_key,
            },
        ).execute()
        invalidate_snapshot_cache()
        return rpc_res.data
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
