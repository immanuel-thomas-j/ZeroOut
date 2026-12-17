"""Intelligence, health, command centre, forecasting, and expiry API routes."""

from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.api.deps import compute_all_predictions, compute_expiry_items
from app.core.config import Settings, get_settings, require_supabase_admin
from app.core.database import load_supply_chain_snapshot
from app.core.security import CurrentUser, get_current_user
from app.engines.network_intelligence import compute_network_interventions
from app.engines.nlem_catalogue import query_nlem_catalogue
from app.engines.procurement import compute_procurement_plan
from app.engines.redistribution import optimize_redistribution
from app.engines.sustainability import compute_sustainability_metrics

router = APIRouter()


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)):
    """Service health and Supabase connection readiness."""
    connected = False
    db_error = None
    if settings.is_supabase_configured:
        try:
            client = require_supabase_admin()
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
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    predictions = compute_all_predictions(snapshot)
    expiry_items = compute_expiry_items(snapshot, predictions)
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

    critical_predictions = [p for p in predictions if p.risk_level == "CRITICAL"]
    high_predictions = [p for p in predictions if p.risk_level == "HIGH"]
    approaching_expiry = [
        e for e in expiry_items if e.expiry_status in ("CRITICAL_EXPIRY", "NEAR_EXPIRY")
    ]
    pending_db_transfers = [
        t for t in snapshot["transfers"] if t["status"] in ("PROPOSED", "APPROVED", "IN_TRANSIT")
    ]
    active_proc = [r for r in procurement if r.recommended_order_qty > 0]

    facility_comparison = []
    for f in snapshot["facilities"]:
        fid = str(f["id"])
        f_preds = [p for p in predictions if p.facility_id == fid]
        f_crit = sum(1 for p in f_preds if p.risk_level == "CRITICAL")
        f_high = sum(1 for p in f_preds if p.risk_level == "HIGH")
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
                "total_usable_stock": sum(p.usable_stock for p in f_preds),
                "critical_skus": f_crit,
                "high_risk_skus": f_high,
                "approaching_expiry_batches": sum(
                    1 for e in approaching_expiry if e.facility_id == fid
                ),
                "health_status": (
                    "CRITICAL" if f_crit > 0 else ("AT_RISK" if f_high > 0 else "HEALTHY")
                ),
            }
        )

    return {
        "kpis": {
            "connected_facilities": len(snapshot["facilities"]),
            "total_medicine_skus": len(snapshot["medicines"]),
            "total_available_inventory": sum(snapshot["usable_by_pair"].values()),
            "critical_stockouts": len(critical_predictions),
            "high_risk_stockouts": len(high_predictions),
            "approaching_expiry_batches": len(approaching_expiry),
            "pending_redistribution_proposals": len(proposals) + len(pending_db_transfers),
            "procurement_requirements_count": len(active_proc),
            "procurement_estimated_cost_usd": round(
                sum(r.estimated_cost_usd for r in active_proc), 2
            ),
            "potential_wastage_units": sum(e.potential_wastage_units for e in expiry_items),
            "potential_wastage_value_usd": round(
                sum(e.potential_wastage_value_usd for e in expiry_items), 2
            ),
        },
        "facility_comparison": facility_comparison,
        "top_risks": [
            p.model_dump(mode="json")
            for p in sorted(
                critical_predictions + high_predictions,
                key=lambda x: x.days_of_stock or 0,
            )[:10]
        ],
        "top_proposals": [p.model_dump(mode="json") for p in proposals[:6]],
        "alerts": [a for a in snapshot["alerts"] if not a.get("is_resolved")][:15],
    }


@router.get("/reference/nlem")
def get_nlem_reference(
    q: Optional[str] = Query(default=None),
    level: Optional[str] = Query(default=None),
    user: CurrentUser = Depends(get_current_user),
):
    """Return official NLEM 2022 reference medicine catalogue (separate from facility stock)."""
    return query_nlem_catalogue(search=q, healthcare_level=level)


@router.get("/sustainability")
def get_sustainability_intelligence(user: CurrentUser = Depends(get_current_user)):
    """Compute defensible sustainability metrics from inventory, expiry, and redistribution data."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    predictions = compute_all_predictions(snapshot)
    expiry_items = compute_expiry_items(snapshot, predictions)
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
    return compute_sustainability_metrics(
        facilities=snapshot["facilities"],
        medicines_by_id=snapshot["medicines_by_id"],
        predictions=predictions,
        expiry_items=expiry_items,
        proposals=proposals,
        procurement=procurement,
        transfers=snapshot["transfers"],
    )


@router.get("/network-intelligence")
def get_network_intelligence(user: CurrentUser = Depends(get_current_user)):
    """Unified Network Intelligence Engine: ranked interventions, counterfactuals, and cascading risks."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    preds = compute_all_predictions(snapshot)
    expiry_items = compute_expiry_items(snapshot, preds)
    return compute_network_interventions(
        predictions=preds,
        expiry_items=expiry_items,
        batches=snapshot["batches"],
        facilities_by_id=snapshot["facilities_by_id"],
        medicines_by_id=snapshot["medicines_by_id"],
        suppliers_by_id=snapshot["suppliers_by_id"],
    )


@router.get("/predictions")
def get_predictions(
    facility_id: Optional[str] = Query(None),
    risk_level: Optional[str] = Query(None),
    user: CurrentUser = Depends(get_current_user),
):
    """Return predictive stockout intelligence for all or filtered facility-medicine pairs."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    preds = compute_all_predictions(snapshot)
    if facility_id:
        preds = [p for p in preds if p.facility_id == facility_id]
    if risk_level:
        preds = [p for p in preds if p.risk_level == risk_level]
    preds.sort(
        key=lambda p: (
            0 if p.risk_level == "CRITICAL" else 1 if p.risk_level == "HIGH" else 2,
            p.days_of_stock or 9999,
        )
    )
    return [p.model_dump(mode="json") for p in preds]


@router.get("/expiry-intelligence")
def get_expiry_intelligence(
    facility_id: Optional[str] = Query(None),
    near_expiry_days: int = Query(90, ge=7, le=365),
    user: CurrentUser = Depends(get_current_user),
):
    """Return batch-level FEFO expiry and wastage analysis."""
    client = require_supabase_admin()
    snapshot = load_supply_chain_snapshot(client)
    preds = compute_all_predictions(snapshot)
    items = compute_expiry_items(snapshot, preds, near_expiry_days=near_expiry_days)
    if facility_id:
        items = [i for i in items if i.facility_id == facility_id]
    return [i.model_dump(mode="json") for i in items]
