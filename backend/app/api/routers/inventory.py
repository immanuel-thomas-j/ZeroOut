"""Inventory adjustment and barcode batch receiving routes."""

from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import require_supabase_admin
from app.core.database import (
    invalidate_snapshot_cache,
    load_supply_chain_snapshot,
    write_audit_log,
)
from app.core.security import CurrentUser, assert_facility_write_access, get_current_user
from app.engines.barcode import parse_gs1_barcode
from app.engines.importer import preview_inventory_import
from app.engines.reconciliation import reconcile_batches_against_movements
from app.schemas.domain import (
    ImportConfirmRequest,
    ImportPreviewRequest,
    InventoryAdjustmentRequest,
    RecallBatchRequest,
    ReceiveBatchRequest,
)

router = APIRouter()


@router.post("/inventory/adjust")
def adjust_inventory(
    req: InventoryAdjustmentRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Adjust batch inventory atomically via PostgreSQL RPC with facility-level authorization."""
    client = require_supabase_admin()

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

    client = require_supabase_admin()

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


@router.post("/inventory/import/preview")
def preview_facility_import(
    req: ImportPreviewRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Validate an uploaded CSV/XLSX file and return valid, invalid, and duplicate rows."""
    assert_facility_write_access(user, req.facility_id)
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    if req.facility_id not in snapshot["facilities_by_id"]:
        raise HTTPException(status_code=404, detail="Target facility not found.")

    try:
        return preview_inventory_import(
            filename=req.filename,
            file_content_base64=req.file_content_base64,
            facility_id=req.facility_id,
            medicines_by_id=snapshot["medicines_by_id"],
            existing_batches=snapshot["batches"],
            column_mapping=req.column_mapping,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/inventory/import/confirm", status_code=status.HTTP_201_CREATED)
def confirm_facility_import(
    req: ImportConfirmRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Persist validated CSV/XLSX inventory & consumption records with facility provenance."""
    assert_facility_write_access(user, req.facility_id)
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client, force_refresh=True)
    if req.facility_id not in snapshot["facilities_by_id"]:
        raise HTTPException(status_code=404, detail="Target facility not found.")

    try:
        preview = preview_inventory_import(
            filename=req.filename,
            file_content_base64=req.file_content_base64,
            facility_id=req.facility_id,
            medicines_by_id=snapshot["medicines_by_id"],
            existing_batches=snapshot["batches"],
            column_mapping=req.column_mapping,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if preview["valid_count"] == 0:
        raise HTTPException(
            status_code=400,
            detail="No valid rows to import. Resolve validation errors and retry.",
        )

    if preview["invalid_count"] > 0 and not req.allow_partial:
        raise HTTPException(
            status_code=400,
            detail=f"{preview['invalid_count']} invalid/duplicate rows detected. Fix them or enable partial import.",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    today_iso = date.today().isoformat()
    imported_batches = 0
    imported_consumption = 0

    for row in preview["valid_rows"]:
        med = snapshot["medicines_by_id"][row["medicine_id"]]
        batch_id = str(uuid4())
        mfg_date = row["manufactured_date"] or today_iso
        core_batch = {
            "id": batch_id,
            "facility_id": req.facility_id,
            "medicine_id": row["medicine_id"],
            "supplier_id": med.get("default_supplier_id"),
            "batch_number": row["batch_number"],
            "manufactured_date": mfg_date,
            "expiry_date": row["expiry_date"],
            "initial_quantity": row["quantity"],
            "quantity_on_hand": row["quantity"],
            "reserved_quantity": 0,
            "unit_cost_usd": float(med.get("unit_cost_usd", 1.0)),
            "status": "ACTIVE",
        }
        provenance_fields = {
            "data_provenance": "facility_imported",
            "source_name": f"import:{req.filename}",
            "verification_status": "FACILITY_VERIFIED",
            "imported_by": user.user_id,
            "retrieved_at": now_iso,
        }
        try:
            client.table("medicine_batches").insert({**core_batch, **provenance_fields}).execute()
        except Exception:
            client.table("medicine_batches").insert(core_batch).execute()

        imported_batches += 1

        client.table("inventory_movements").insert(
            {
                "id": str(uuid4()),
                "facility_id": req.facility_id,
                "medicine_id": row["medicine_id"],
                "batch_id": batch_id,
                "movement_type": "RECEIPT",
                "quantity_delta": row["quantity"],
                "balance_after": row["quantity"],
                "reference_type": "CSV_XLSX_IMPORT",
                "reason": f"Imported from {req.filename}",
                "performed_by": user.user_id,
            }
        ).execute()

        if row.get("daily_consumption") and row["daily_consumption"] > 0:
            cons_core = {
                "id": str(uuid4()),
                "facility_id": req.facility_id,
                "medicine_id": row["medicine_id"],
                "record_date": today_iso,
                "quantity_consumed": int(round(row["daily_consumption"])),
            }
            try:
                client.table("consumption_records").insert(
                    {
                        **cons_core,
                        "data_provenance": "facility_imported",
                        "source_name": f"import:{req.filename}",
                        "verification_status": "FACILITY_VERIFIED",
                        "imported_by": user.user_id,
                    }
                ).execute()
            except Exception:
                client.table("consumption_records").insert(cons_core).execute()
            imported_consumption += 1

    job_status = "PARTIAL" if preview["invalid_count"] > 0 else "COMPLETED"
    job_id = str(uuid4())
    try:
        client.table("import_jobs").insert(
            {
                "id": job_id,
                "facility_id": req.facility_id,
                "imported_by": user.user_id,
                "filename": req.filename,
                "file_format": preview["file_format"],
                "data_provenance": "facility_imported",
                "total_rows": preview["total_rows"],
                "valid_rows": preview["valid_count"],
                "invalid_rows": preview["invalid_count"],
                "duplicate_rows": preview["duplicate_count"],
                "imported_batches_count": imported_batches,
                "imported_consumption_count": imported_consumption,
                "status": job_status,
                "error_summary": [
                    {"row": r["row_number"], "errors": r["errors"]}
                    for r in preview["invalid_rows"][:25]
                ],
            }
        ).execute()
    except Exception:
        pass

    write_audit_log(
        client=client,
        actor_id=user.user_id,
        actor_role=user.role,
        facility_id=req.facility_id,
        action="FACILITY_INVENTORY_IMPORTED",
        entity_type="import_jobs",
        entity_id=job_id,
        details={
            "filename": req.filename,
            "data_provenance": "facility_imported",
            "imported_batches": imported_batches,
            "imported_consumption": imported_consumption,
            "invalid_rows": preview["invalid_count"],
            "status": job_status,
        },
    )
    invalidate_snapshot_cache()

    return {
        "job_id": job_id,
        "status": job_status,
        "data_provenance": "facility_imported",
        "imported_batches_count": imported_batches,
        "imported_consumption_count": imported_consumption,
        "skipped_invalid_count": preview["invalid_count"],
    }


@router.get("/inventory/import/history")
def get_import_history(user: CurrentUser = Depends(get_current_user)):
    """Return facility inventory import audit history."""
    client = require_supabase_admin()
    try:
        query = client.table("import_jobs").select("*").order("created_at", desc=True).limit(50)
        if user.role == "facility_manager" and user.facility_id:
            query = query.eq("facility_id", user.facility_id)
        return query.execute().data or []
    except Exception:
        return []


@router.get("/inventory/reconcile")
def reconcile_inventory_ledger(user: CurrentUser = Depends(get_current_user)):
    """Compare batch quantity_on_hand against all recorded inventory_movements (paginated)."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    batches = snapshot["batches"]
    if user.role == "facility_manager" and user.facility_id:
        batches = [b for b in batches if str(b["facility_id"]) == user.facility_id]

    page_size = 1000
    offset = 0
    seen_ids = set()
    movements = []
    while True:
        try:
            mv_query = (
                client.table("inventory_movements")
                .select("id, batch_id, quantity_delta")
                .order("id", desc=False)
                .range(offset, offset + page_size - 1)
            )
            if user.role == "facility_manager" and user.facility_id:
                mv_query = mv_query.eq("facility_id", user.facility_id)
            page = mv_query.execute().data or []
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Failed to paginate inventory_movements at offset {offset}: {exc}",
            ) from exc

        for row in page:
            rid = row.get("id")
            if rid is not None:
                if rid in seen_ids:
                    continue
                seen_ids.add(rid)
            movements.append(row)

        if len(page) < page_size:
            break
        offset += page_size

    return reconcile_batches_against_movements(
        batches=batches,
        movements=movements,
        facilities_by_id=snapshot["facilities_by_id"],
        medicines_by_id=snapshot["medicines_by_id"],
    )


@router.post("/inventory/batches/{batch_id}/recall")
def recall_batch(
    batch_id: str,
    req: RecallBatchRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Mark a batch RECALLED (with QUARANTINED fallback) so FEFO & redistribution exclude it."""
    client = require_supabase_admin()
    batch_res = (
        client.table("medicine_batches")
        .select("id, facility_id, batch_number, status")
        .eq("id", batch_id)
        .limit(1)
        .execute()
    )
    if not batch_res.data:
        raise HTTPException(status_code=404, detail="Medicine batch not found.")
    batch = batch_res.data[0]
    assert_facility_write_access(user, batch["facility_id"])

    applied_status = "RECALLED"
    try:
        client.table("medicine_batches").update({"status": "RECALLED"}).eq("id", batch_id).execute()
    except Exception:
        applied_status = "QUARANTINED"
        client.table("medicine_batches").update({"status": "QUARANTINED"}).eq("id", batch_id).execute()

    write_audit_log(
        client=client,
        actor_id=user.user_id,
        actor_role=user.role,
        facility_id=batch["facility_id"],
        action="BATCH_RECALLED",
        entity_type="medicine_batches",
        entity_id=batch_id,
        details={
            "batch_number": batch["batch_number"],
            "applied_status": applied_status,
            "reason": req.reason,
        },
    )
    invalidate_snapshot_cache()
    return {"batch_id": batch_id, "status": applied_status, "reason": req.reason}
