"""What-If Simulator, Decision Briefing Assistant, and Cold-Chain Telemetry routes."""

from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import compute_all_predictions, compute_expiry_items
from app.core.config import Settings, get_settings, get_supabase_admin
from app.core.database import invalidate_snapshot_cache, load_supply_chain_snapshot, write_audit_log
from app.core.security import CurrentUser, assert_facility_write_access, get_current_user
from app.engines.assistant import answer_decision_query
from app.engines.cold_chain import evaluate_cold_chain_reading
from app.engines.procurement import compute_procurement_plan
from app.engines.redistribution import optimize_redistribution
from app.engines.simulator import run_what_if_simulation
from app.schemas.domain import (
    AssistantQueryRequest,
    ColdChainTelemetryRequest,
    WhatIfSimulationRequest,
)

router = APIRouter()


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
    preds = compute_all_predictions(snapshot)
    if req.facility_id:
        preds = [p for p in preds if p.facility_id == req.facility_id]
    if req.medicine_id:
        preds = [p for p in preds if p.medicine_id == req.medicine_id]

    expiry_items = compute_expiry_items(snapshot, preds)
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
    cold_batches.sort(
        key=lambda x: (0 if x["status"] == "QUARANTINED" else 1, x["expiry_date"])
    )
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
