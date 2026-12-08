"""Inventory adjustments, barcode batch receiving, redistribution transfers, and procurement routes."""

from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import compute_all_predictions
from app.core.config import get_supabase_admin
from app.core.database import invalidate_snapshot_cache, load_supply_chain_snapshot, write_audit_log
from app.core.security import (
    CurrentUser,
    assert_facility_write_access,
    get_current_user,
    require_roles,
)
from app.engines.barcode import parse_gs1_barcode
from app.engines.procurement import compute_procurement_plan
from app.engines.redistribution import optimize_redistribution
from app.schemas.domain import (
    CreatePurchaseOrderRequest,
    CreateTransferRequest,
    InventoryAdjustmentRequest,
    ReceiveBatchRequest,
    TransferActionRequest,
)

router = APIRouter()


@router.post("/inventory/adjust")
def adjust_inventory(
    req: InventoryAdjustmentRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Adjust batch inventory atomically via PostgreSQL RPC with facility-level authorization."""
    client = get_supabase_admin()
    assert client is not None

    batch_res = (
        client.table("medicine_batches")
        .select("id, facility_id")
        .eq("id", req.batch_id)
        .limit(1)
        .execute()
    )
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


@router.get("/redistribution/proposals")
def get_redistribution_proposals(user: CurrentUser = Depends(get_current_user)):
    """Compute optimal constraint-based redistribution proposals."""
    client = get_supabase_admin()
    assert client is not None
    snapshot = load_supply_chain_snapshot(client)
    preds = compute_all_predictions(snapshot)
    proposals = optimize_redistribution(
        predictions=preds,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
    )
    return [p.model_dump(mode="json") for p in proposals]


@router.post("/transfers", status_code=status.HTTP_201_CREATED)
def create_transfer_proposal(
    req: CreateTransferRequest,
    user: CurrentUser = Depends(
        require_roles("regional_coordinator", "supply_admin", "facility_manager")
    ),
):
    """Persist a PROPOSED stock transfer without mutating physical inventory."""
    client = get_supabase_admin()
    assert client is not None

    if req.source_facility_id == req.destination_facility_id:
        raise HTTPException(
            status_code=400, detail="Source and destination facilities must differ."
        )

    batch_res = (
        client.table("medicine_batches")
        .select("*")
        .eq("id", req.batch_id)
        .eq("facility_id", req.source_facility_id)
        .limit(1)
        .execute()
    )
    if not batch_res.data:
        raise HTTPException(
            status_code=404, detail="Source batch not found at donor facility."
        )

    batch = batch_res.data[0]
    usable_batch = int(batch["quantity_on_hand"]) - int(batch.get("reserved_quantity", 0))
    if req.quantity > usable_batch:
        raise HTTPException(
            status_code=400,
            detail=f"Requested {req.quantity} exceeds usable batch stock ({usable_batch}).",
        )

    snapshot = load_supply_chain_snapshot(client)
    donor_usable_total = snapshot["usable_by_pair"].get(
        (req.source_facility_id, req.medicine_id), 0
    )
    inv_row = next(
        (
            r
            for r in snapshot["inventory_rows"]
            if str(r["facility_id"]) == req.source_facility_id
            and str(r["medicine_id"]) == req.medicine_id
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
    user: CurrentUser = Depends(
        require_roles("regional_coordinator", "supply_admin", "facility_manager")
    ),
):
    """Approve, dispatch, complete (atomic RPC), reject, or cancel a stock transfer."""
    client = get_supabase_admin()
    assert client is not None

    tr_res = client.table("stock_transfers").select("*").eq("id", transfer_id).limit(1).execute()
    if not tr_res.data:
        raise HTTPException(status_code=404, detail="Transfer not found.")
    tr = tr_res.data[0]

    if req.action in ("APPROVE", "REJECT") and user.role not in (
        "regional_coordinator",
        "supply_admin",
    ):
        raise HTTPException(
            status_code=403,
            detail="Only Regional Coordinators or Supply Admins can approve/reject transfers.",
        )

    if req.action == "COMPLETE":
        if tr["status"] not in ("APPROVED", "IN_TRANSIT"):
            raise HTTPException(
                status_code=400, detail=f"Cannot complete transfer from status {tr['status']}."
            )
        try:
            res = client.rpc(
                "execute_stock_transfer",
                {"p_transfer_id": transfer_id, "p_actor_id": user.user_id},
            ).execute()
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
    client.table("stock_transfers").update({"status": new_status, **extra}).eq(
        "id", transfer_id
    ).execute()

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
