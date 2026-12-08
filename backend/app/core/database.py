"""Supabase data access and snapshot loader for MEDIPULSE AI."""

from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Tuple
from uuid import uuid4

from supabase import Client


def load_supply_chain_snapshot(client: Client) -> Dict[str, Any]:
    """Load current relational state from Supabase PostgreSQL for deterministic engines."""
    facilities = client.table("facilities").select("*").eq("is_active", True).execute().data or []
    medicines = client.table("medicines").select("*").execute().data or []
    suppliers = client.table("suppliers").select("*").eq("is_active", True).execute().data or []
    inventory_rows = client.table("inventory").select("*").execute().data or []
    batches = client.table("medicine_batches").select("*").execute().data or []
    purchase_orders = client.table("purchase_orders").select("*").execute().data or []
    transfers = client.table("stock_transfers").select("*, transfer_items(*)").execute().data or []
    alerts = client.table("alerts").select("*").order("created_at", desc=True).limit(200).execute().data or []

    # Load last 180 days of consumption records
    cutoff = (date.today() - timedelta(days=180)).isoformat()
    consumption_rows = (
        client.table("consumption_records")
        .select("facility_id, medicine_id, record_date, quantity_consumed")
        .gte("record_date", cutoff)
        .order("record_date", desc=False)
        .execute()
        .data
        or []
    )

    facilities_by_id = {str(f["id"]): f for f in facilities}
    medicines_by_id = {str(m["id"]): m for m in medicines}
    suppliers_by_id = {str(s["id"]): s for s in suppliers}

    # Aggregate consumption by (facility_id, medicine_id, date)
    daily_agg: Dict[Tuple[str, str, date], int] = {}
    for row in consumption_rows:
        d = date.fromisoformat(str(row["record_date"]))
        k = (str(row["facility_id"]), str(row["medicine_id"]), d)
        daily_agg[k] = daily_agg.get(k, 0) + int(row["quantity_consumed"])

    consumption_by_pair: Dict[Tuple[str, str], List[Tuple[date, int]]] = {}
    for (fid, mid, d), qty in daily_agg.items():
        consumption_by_pair.setdefault((fid, mid), []).append((d, qty))

    # Open PO quantities
    open_po_qty_by_pair: Dict[Tuple[str, str], int] = {}
    for po in purchase_orders:
        if po["status"] in ("SUBMITTED", "APPROVED", "IN_TRANSIT", "PARTIALLY_RECEIVED"):
            remaining = max(0, int(po["quantity_ordered"]) - int(po.get("quantity_received", 0)))
            k = (str(po["facility_id"]), str(po["medicine_id"]))
            open_po_qty_by_pair[k] = open_po_qty_by_pair.get(k, 0) + remaining

    # Pending incoming transfers (APPROVED or IN_TRANSIT)
    pending_transfer_in_by_pair: Dict[Tuple[str, str], int] = {}
    for tr in transfers:
        if tr["status"] in ("APPROVED", "IN_TRANSIT"):
            dest = str(tr["destination_facility_id"])
            for item in tr.get("transfer_items", []) or []:
                k = (dest, str(item["medicine_id"]))
                pending_transfer_in_by_pair[k] = pending_transfer_in_by_pair.get(k, 0) + int(item["quantity"])

    # Usable & reserved stock per (facility_id, medicine_id) from active non-expired batches
    today = date.today()
    usable_by_pair: Dict[Tuple[str, str], int] = {}
    reserved_by_pair: Dict[Tuple[str, str], int] = {}
    for b in batches:
        if b.get("status") != "ACTIVE":
            continue
        exp = date.fromisoformat(str(b["expiry_date"]))
        if exp <= today:
            continue
        k = (str(b["facility_id"]), str(b["medicine_id"]))
        qty = int(b["quantity_on_hand"])
        res = int(b.get("reserved_quantity", 0))
        usable_by_pair[k] = usable_by_pair.get(k, 0) + max(0, qty - res)
        reserved_by_pair[k] = reserved_by_pair.get(k, 0) + res

    return {
        "facilities": facilities,
        "facilities_by_id": facilities_by_id,
        "medicines": medicines,
        "medicines_by_id": medicines_by_id,
        "suppliers": suppliers,
        "suppliers_by_id": suppliers_by_id,
        "inventory_rows": inventory_rows,
        "batches": batches,
        "purchase_orders": purchase_orders,
        "transfers": transfers,
        "alerts": alerts,
        "consumption_by_pair": consumption_by_pair,
        "open_po_qty_by_pair": open_po_qty_by_pair,
        "pending_transfer_in_by_pair": pending_transfer_in_by_pair,
        "usable_by_pair": usable_by_pair,
        "reserved_by_pair": reserved_by_pair,
    }


def write_audit_log(
    client: Client,
    actor_id: str,
    actor_role: str,
    facility_id: str | None,
    action: str,
    entity_type: str,
    entity_id: str,
    details: Dict[str, Any],
) -> None:
    """Append an immutable entry to audit_logs."""
    client.table("audit_logs").insert(
        {
            "id": str(uuid4()),
            "actor_id": actor_id,
            "actor_role": actor_role,
            "facility_id": facility_id,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "details": details,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    ).execute()
