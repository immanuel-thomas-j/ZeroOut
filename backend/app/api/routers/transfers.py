"""Redistribution proposals and stock transfer lifecycle routes."""

from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import compute_all_predictions
from app.core.config import require_supabase_admin
from app.core.database import invalidate_snapshot_cache, load_supply_chain_snapshot, write_audit_log
from app.core.security import (
    CurrentUser,
    assert_facility_write_access,
    get_current_user,
    require_roles,
)
from app.engines.redistribution import optimize_redistribution
from app.schemas.domain import CreateTransferRequest, TransferActionRequest

router = APIRouter()


@router.get("/redistribution/proposals")
def get_redistribution_proposals(user: CurrentUser = Depends(get_current_user)):
    """Compute optimal constraint-based redistribution proposals."""
    client = require_supabase_admin()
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
    if req.source_facility_id == req.destination_facility_id:
        raise HTTPException(
            status_code=400, detail="Source and destination facilities must differ."
        )

    assert_facility_write_access(user, req.source_facility_id)

    client = require_supabase_admin()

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
    batch_status = batch.get("status", "ACTIVE")
    if batch_status != "ACTIVE":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot propose transfer for batch with status '{batch_status}'. Only ACTIVE batches are eligible.",
        )

    exp_raw = batch.get("expiry_date")
    if exp_raw:
        exp_date = exp_raw if isinstance(exp_raw, date) else date.fromisoformat(str(exp_raw))
        if exp_date <= date.today():
            raise HTTPException(
                status_code=400,
                detail=f"Cannot propose transfer for expired batch ({exp_date.isoformat()}).",
            )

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
    client = require_supabase_admin()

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

    if req.action in ("DISPATCH", "CANCEL"):
        assert_facility_write_access(user, tr["source_facility_id"])
    elif req.action == "COMPLETE":
        assert_facility_write_access(user, tr["destination_facility_id"])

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
