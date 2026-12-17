"""Supabase data access and snapshot loader for ZeroOut."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from threading import Lock
import time
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from supabase import Client

_CACHE_TTL_SECONDS = 60.0
_cache_lock = Lock()
_snapshot_cache: Optional[Tuple[float, Dict[str, Any]]] = None


def invalidate_snapshot_cache() -> None:
    """Clear the cached supply-chain snapshot after any inventory/transfer/PO mutation."""
    global _snapshot_cache
    with _cache_lock:
        _snapshot_cache = None
    from app.api.deps import clear_computed_cache

    clear_computed_cache()


def load_supply_chain_snapshot(client: Client, force_refresh: bool = False) -> Dict[str, Any]:
    """
    Load current relational state from Supabase PostgreSQL using parallel queries
    and a short-lived 30s TTL cache invalidated on every mutation.
    """
    global _snapshot_cache
    now = time.monotonic()
    if not force_refresh:
        with _cache_lock:
            if _snapshot_cache is not None and (now - _snapshot_cache[0]) < _CACHE_TTL_SECONDS:
                return _snapshot_cache[1]

    # 45 days covers 30-day std-dev + 14-day moving average + 30-day chart history
    cutoff = (date.today() - timedelta(days=45)).isoformat()

    def _q_facilities():
        return client.table("facilities").select("*").eq("is_active", True).execute().data or []

    def _q_medicines():
        return client.table("medicines").select("*").execute().data or []

    def _q_suppliers():
        return client.table("suppliers").select("*").eq("is_active", True).execute().data or []

    def _q_inventory():
        return client.table("inventory").select("*").execute().data or []

    def _q_batches():
        return client.table("medicine_batches").select("*").execute().data or []

    def _q_pos():
        return client.table("purchase_orders").select("*").execute().data or []

    def _q_transfers():
        return client.table("stock_transfers").select("*, transfer_items(*)").execute().data or []

    def _q_alerts():
        return client.table("alerts").select("*").order("created_at", desc=True).limit(100).execute().data or []

    def _q_consumption():
        return (
            client.table("consumption_records")
            .select("facility_id, medicine_id, record_date, quantity_consumed")
            .gte("record_date", cutoff)
            .order("record_date", desc=False)
            .limit(5000)
            .execute()
            .data
            or []
        )

    with ThreadPoolExecutor(max_workers=9) as pool:
        f_fac = pool.submit(_q_facilities)
        f_med = pool.submit(_q_medicines)
        f_sup = pool.submit(_q_suppliers)
        f_inv = pool.submit(_q_inventory)
        f_bat = pool.submit(_q_batches)
        f_po = pool.submit(_q_pos)
        f_tr = pool.submit(_q_transfers)
        f_al = pool.submit(_q_alerts)
        f_con = pool.submit(_q_consumption)

        facilities = f_fac.result()
        medicines = f_med.result()
        suppliers = f_sup.result()
        inventory_rows = f_inv.result()
        batches = f_bat.result()
        purchase_orders = f_po.result()
        transfers = f_tr.result()
        alerts = f_al.result()
        consumption_rows = f_con.result()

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

    snapshot = {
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

    with _cache_lock:
        _snapshot_cache = (time.monotonic(), snapshot)
    return snapshot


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
