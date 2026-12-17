"""Dedicated tests for P0 transfer safety, P1 atomic PO RPC, P2 logger F/C & pagination."""

import base64
from datetime import date, timedelta

from fastapi.testclient import TestClient
import pytest

from app.api.routers import inventory as inventory_router
from app.api.routers import transfers as transfers_router
from app.core.security import CurrentUser, get_current_user
from app.engines.cold_chain import MAX_LOGGER_BYTES, MAX_LOGGER_ROWS, parse_temperature_logger_file
from app.main import app

client = TestClient(app)


@pytest.mark.parametrize(
    "batch_status,days_offset",
    [
        ("RECALLED", 90),
        ("QUARANTINED", 90),
        ("EXPIRED", 90),
        ("ACTIVE", -5),  # expired date
    ],
)
def test_create_transfer_proposal_rejects_unsafe_batches(monkeypatch, batch_status, days_offset):
    exp_str = (date.today() + timedelta(days=days_offset)).isoformat()

    class _FakeTable:
        def select(self, *_a, **_kw):
            return self

        def eq(self, *_a, **_kw):
            return self

        def limit(self, *_a, **_kw):
            return self

        def execute(self):
            return type(
                "R",
                (),
                {
                    "data": [
                        {
                            "id": "b1",
                            "facility_id": "fac-1",
                            "medicine_id": "med-1",
                            "quantity_on_hand": 200,
                            "reserved_quantity": 0,
                            "status": batch_status,
                            "expiry_date": exp_str,
                        }
                    ]
                },
            )()

    class _FakeClient:
        def table(self, _name):
            return _FakeTable()

    monkeypatch.setattr(transfers_router, "require_supabase_admin", lambda: _FakeClient())
    rc = CurrentUser(user_id="u2", email="c@z.demo", role="regional_coordinator")
    app.dependency_overrides[get_current_user] = lambda: rc
    try:
        resp = client.post(
            "/api/v1/transfers",
            json={
                "source_facility_id": "fac-1",
                "destination_facility_id": "fac-2",
                "medicine_id": "med-1",
                "batch_id": "b1",
                "quantity": 10,
                "priority": "HIGH",
                "distance_km": 10.0,
                "estimated_transit_hours": 0.5,
                "justification": "Test unsafe batch rejection",
            },
        )
        assert resp.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_cold_chain_logger_fahrenheit_unsupported_units_and_limits():
    # 1. Fahrenheit within 2-8C (39.2F == 4.0C) -> NORMAL
    f_ok = base64.b64encode(b"timestamp,temp\n2026-12-18T08:00Z,39.2 F\n").decode("ascii")
    r_ok = parse_temperature_logger_file(
        filename="log.txt",
        file_content_base64=f_ok,
        facility_id="f1",
        facility_name="Depot",
        sensor_id="S1",
        batches=[],
        medicines_by_id={},
        facilities_by_id={},
    )
    assert r_ok["is_excursion"] is False
    assert r_ok["min_temp_c"] == 4.0

    # 2. Fahrenheit excursion (50.0°F == 10.0°C) -> HEAT_EXCURSION
    f_bad = base64.b64encode(b"timestamp,temp\n2026-12-18T08:00Z,50.0\xc2\xb0F\n").decode("ascii")
    r_bad = parse_temperature_logger_file(
        filename="log.csv",
        file_content_base64=f_bad,
        facility_id="f1",
        facility_name="Depot",
        sensor_id="S1",
        batches=[],
        medicines_by_id={},
        facilities_by_id={},
    )
    assert r_bad["is_excursion"] is True
    assert r_bad["excursion_type"] == "HEAT_EXCURSION"
    assert r_bad["temperature_c"] == 10.0
    assert r_bad["worst_original_unit"] == "F"

    # 3. Unsupported unit (Kelvin) -> ValueError
    k_b64 = base64.b64encode(b"timestamp,temp\n2026-12-18T08:00Z,280K\n").decode("ascii")
    with pytest.raises(ValueError, match="Unsupported temperature unit"):
        parse_temperature_logger_file(
            filename="log.csv",
            file_content_base64=k_b64,
            facility_id="f1",
            facility_name="Depot",
            sensor_id="S1",
            batches=[],
            medicines_by_id={},
            facilities_by_id={},
        )

    # 4. Oversized >2MB -> ValueError
    big_b64 = base64.b64encode(b"a" * (MAX_LOGGER_BYTES + 1)).decode("ascii")
    with pytest.raises(ValueError, match="maximum allowed size"):
        parse_temperature_logger_file(
            filename="big.csv",
            file_content_base64=big_b64,
            facility_id="f1",
            facility_name="Depot",
            sensor_id="S1",
            batches=[],
            medicines_by_id={},
            facilities_by_id={},
        )

    # 5. >20,000 rows -> ValueError
    many_rows = "\n".join(["2026-12-18T08:00Z,4.0"] * (MAX_LOGGER_ROWS + 1))
    with pytest.raises(ValueError, match="maximum allowed"):
        parse_temperature_logger_file(
            filename="many.csv",
            file_content_base64=base64.b64encode(many_rows.encode("utf-8")).decode("ascii"),
            facility_id="f1",
            facility_name="Depot",
            sensor_id="S1",
            batches=[],
            medicines_by_id={},
            facilities_by_id={},
        )


def test_reconcile_paginates_and_deduplicates_without_truncation(monkeypatch):
    page1 = [{"id": f"m-{i}", "batch_id": "b1", "quantity_delta": 1} for i in range(1000)]
    # Include a duplicate id 'm-999' on page 2 to verify deduplication
    page2 = [{"id": "m-999", "batch_id": "b1", "quantity_delta": 1}, {"id": "m-1000", "batch_id": "b1", "quantity_delta": 1}]

    class _FakeTable:
        def __init__(self):
            self._offset = 0

        def select(self, *_a, **_kw):
            return self

        def order(self, *_a, **_kw):
            return self

        def eq(self, *_a, **_kw):
            return self

        def range(self, start, _end):
            self._offset = start
            return self

        def execute(self):
            return type("R", (), {"data": page1 if self._offset == 0 else page2})()

    class _FakeClient:
        def table(self, _name):
            return _FakeTable()

    fake_snap = {
        "batches": [{"id": "b1", "batch_number": "B1", "facility_id": "f1", "medicine_id": "m1", "quantity_on_hand": 1001, "initial_quantity": 1001, "status": "ACTIVE"}],
        "facilities_by_id": {"f1": {"name": "Depot"}},
        "medicines_by_id": {"m1": {"name": "ORS"}},
    }
    monkeypatch.setattr(inventory_router, "require_supabase_admin", lambda: _FakeClient())
    monkeypatch.setattr(inventory_router, "load_supply_chain_snapshot", lambda _c: fake_snap)

    rc = CurrentUser(user_id="u2", email="c@z.demo", role="regional_coordinator")
    app.dependency_overrides[get_current_user] = lambda: rc
    try:
        resp = client.get("/api/v1/inventory/reconcile")
        assert resp.status_code == 200
        body = resp.json()
        assert body["summary"]["matched_count"] == 1
        assert body["items"][0]["movement_count"] == 1001
        assert body["items"][0]["movement_sum"] == 1001
    finally:
        app.dependency_overrides.clear()
