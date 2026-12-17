"""Read-only batch-level inventory movement reconciliation engine."""

from typing import Any, Dict, List


def reconcile_batches_against_movements(
    batches: List[Dict[str, Any]],
    movements: List[Dict[str, Any]],
    facilities_by_id: Dict[str, Dict[str, Any]],
    medicines_by_id: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    """Compare each batch's quantity_on_hand against recorded inventory_movements.

    Never silently modifies stock; surfaces discrepancies for operator audit.
    """
    movement_sums: Dict[str, int] = {}
    movement_counts: Dict[str, int] = {}
    for mv in movements:
        bid = mv.get("batch_id")
        if not bid:
            continue
        bid_str = str(bid)
        movement_sums[bid_str] = movement_sums.get(bid_str, 0) + int(mv.get("quantity_delta", 0))
        movement_counts[bid_str] = movement_counts.get(bid_str, 0) + 1

    items: List[Dict[str, Any]] = []
    discrepancy_count = 0
    matched_count = 0
    untracked_count = 0

    for b in batches:
        bid = str(b["id"])
        on_hand = int(b.get("quantity_on_hand", 0))
        mv_count = movement_counts.get(bid, 0)
        mv_sum = movement_sums.get(bid, 0)

        if mv_count == 0:
            status = "NO_MOVEMENTS"
            diff = on_hand - int(b.get("initial_quantity", 0))
            untracked_count += 1
        elif mv_sum == on_hand:
            status = "MATCHED"
            diff = 0
            matched_count += 1
        else:
            status = "DISCREPANCY"
            diff = on_hand - mv_sum
            discrepancy_count += 1

        fac = facilities_by_id.get(str(b.get("facility_id")), {})
        med = medicines_by_id.get(str(b.get("medicine_id")), {})
        items.append(
            {
                "batch_id": bid,
                "batch_number": b.get("batch_number", ""),
                "facility_id": str(b.get("facility_id", "")),
                "facility_name": fac.get("name", ""),
                "medicine_name": med.get("name", ""),
                "batch_status": b.get("status", ""),
                "data_provenance": b.get("data_provenance", "synthetic_demo"),
                "quantity_on_hand": on_hand,
                "movement_sum": mv_sum,
                "movement_count": mv_count,
                "discrepancy_delta": diff,
                "reconciliation_status": status,
            }
        )

    # Sort discrepancies first
    order = {"DISCREPANCY": 0, "NO_MOVEMENTS": 1, "MATCHED": 2}
    items.sort(key=lambda x: (order.get(x["reconciliation_status"], 9), x["batch_number"]))

    return {
        "summary": {
            "total_batches": len(items),
            "matched_count": matched_count,
            "discrepancy_count": discrepancy_count,
            "untracked_count": untracked_count,
        },
        "items": items,
    }
