"""Tests for NLEM 2022 reference catalogue and facility CSV/XLSX importer."""

import base64
import io
import zipfile

from fastapi.testclient import TestClient

from app.api.routers import inventory as inventory_router
from app.core.security import CurrentUser, get_current_user
from app.engines.importer import preview_inventory_import
from app.engines.nlem_catalogue import query_nlem_catalogue
from app.main import app

client = TestClient(app)


def _b64(text: str) -> str:
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


def _make_xlsx_b64(headers, rows) -> str:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        row_xml = []
        all_rows = [headers, *rows]
        for r_idx, row in enumerate(all_rows, start=1):
            cells = "".join(
                f'<c r="A{r_idx}" t="inlineStr"><is><t>{val}</t></is></c>' for val in row
            )
            row_xml.append(f'<row r="{r_idx}">{cells}</row>')
        ws = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(row_xml)}</sheetData>'
            "</worksheet>"
        )
        zf.writestr("xl/worksheets/sheet1.xml", ws)
    return base64.b64encode(buf.getvalue()).decode("ascii")


SAMPLE_MEDS = {
    "med-1": {
        "id": "med-1",
        "sku_code": "MED-001",
        "name": "Amoxicillin 500mg",
        "generic_name": "Amoxicillin",
        "unit_of_measure": "capsules",
        "unit_cost_usd": 0.15,
    },
    "med-2": {
        "id": "med-2",
        "sku_code": "MED-002",
        "name": "Oral Rehydration Salts (ORS)",
        "generic_name": "Oral Rehydration Salts (ORS)",
        "unit_of_measure": "sachets",
        "unit_cost_usd": 0.10,
    },
}


def test_nlem_2022_reference_catalogue_and_endpoint():
    res = query_nlem_catalogue(search="amoxicillin", healthcare_level="P")
    assert res["count"] >= 1
    assert res["items"][0]["nlem_code"] == "NLEM-2022-06.01"
    assert res["items"][0]["verification_status"] == "OFFICIAL_REFERENCE"
    assert "not live hospital stock" in res["stock_availability_disclaimer"].lower()

    user = CurrentUser(user_id="u1", email="u1@zeroout.demo", role="regional_coordinator")
    app.dependency_overrides[get_current_user] = lambda: user
    try:
        resp = client.get("/api/v1/reference/nlem?q=insulin")
        assert resp.status_code == 200
        assert resp.json()["count"] >= 1
    finally:
        app.dependency_overrides.clear()


def test_csv_preview_valid_invalid_duplicate_and_bad_dates():
    csv_text = "\n".join(
        [
            "medicine,batch_number,quantity,manufactured_date,expiry_date,daily_consumption",
            "Amoxicillin 500mg,BATCH-NEW-01,200,2026-01-01,2027-12-31,15",
            "Amoxicillin 500mg,BATCH-NEW-01,100,2026-01-01,2027-12-31,10",  # duplicate in file
            "Unknown Drug XYZ,BATCH-02,50,2026-01-01,2027-12-31,5",  # unmatched medicine
            "MED-002,BATCH-03,-10,2026-05-01,2026-01-01,5",  # negative qty & expiry <= mfg
            "MED-002,BATCH-EXISTING,50,2026-01-01,2027-10-01,5",  # duplicate in DB
        ]
    )
    existing = [{"facility_id": "fac-1", "medicine_id": "med-2", "batch_number": "BATCH-EXISTING"}]
    preview = preview_inventory_import(
        filename="stock.csv",
        file_content_base64=_b64(csv_text),
        facility_id="fac-1",
        medicines_by_id=SAMPLE_MEDS,
        existing_batches=existing,
    )
    assert preview["total_rows"] == 5
    assert preview["valid_count"] == 1
    assert preview["invalid_count"] == 4
    assert preview["duplicate_count"] == 2
    assert preview["valid_rows"][0]["nlem_code"] == "NLEM-2022-06.01"
    assert preview["valid_rows"][0]["data_provenance"] == "facility_imported"


def test_xlsx_preview_works():
    xlsx_b64 = _make_xlsx_b64(
        ["medicine", "batch_number", "quantity", "expiry_date"],
        [["Amoxicillin 500mg", "XLSX-B1", "120", "2027-09-30"]],
    )
    preview = preview_inventory_import(
        filename="stock.xlsx",
        file_content_base64=xlsx_b64,
        facility_id="fac-1",
        medicines_by_id=SAMPLE_MEDS,
        existing_batches=[],
    )
    assert preview["file_format"] == "xlsx"
    assert preview["valid_count"] == 1
    assert preview["valid_rows"][0]["batch_number"] == "XLSX-B1"


def test_importer_rejects_invalid_file_and_missing_columns():
    try:
        preview_inventory_import(
            filename="bad.txt",
            file_content_base64=_b64("a,b\n1,2"),
            facility_id="fac-1",
            medicines_by_id=SAMPLE_MEDS,
            existing_batches=[],
        )
        assert False, "Expected ValueError for unsupported format"
    except ValueError as exc:
        assert "Unsupported file format" in str(exc)

    try:
        preview_inventory_import(
            filename="missing_cols.csv",
            file_content_base64=_b64("medicine,notes\nAmoxicillin,hello"),
            facility_id="fac-1",
            medicines_by_id=SAMPLE_MEDS,
            existing_batches=[],
        )
        assert False, "Expected ValueError for missing columns"
    except ValueError as exc:
        assert "Missing required column mappings" in str(exc)


def test_unauthorized_facility_import_blocked():
    fm = CurrentUser(
        user_id="u1",
        email="mgr@phc1.org",
        role="facility_manager",
        facility_id="fac-1",
    )
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        resp = client.post(
            "/api/v1/inventory/import/confirm",
            json={
                "facility_id": "fac-2",
                "filename": "stock.csv",
                "file_content_base64": _b64("medicine,batch_number,quantity,expiry_date\nMED-001,B1,10,2027-12-31"),
            },
        )
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_partial_import_confirm_persists_valid_rows_and_invalidates_cache(monkeypatch):
    inserted_tables = []

    class _FakeTable:
        def __init__(self, name):
            self.name = name

        def insert(self, payload):
            inserted_tables.append((self.name, payload))
            return self

        def execute(self):
            return type("Resp", (), {"data": []})()

    class _FakeClient:
        def table(self, name):
            return _FakeTable(name)

    fake_snapshot = {
        "facilities_by_id": {"fac-1": {"id": "fac-1", "name": "PHC 1"}},
        "medicines_by_id": SAMPLE_MEDS,
        "batches": [],
    }
    monkeypatch.setattr(inventory_router, "require_supabase_admin", lambda: _FakeClient())
    monkeypatch.setattr(
        inventory_router, "load_supply_chain_snapshot", lambda _c, force_refresh=False: fake_snapshot
    )
    monkeypatch.setattr(inventory_router, "write_audit_log", lambda **_kwargs: None)

    rc = CurrentUser(user_id="u2", email="coord@zeroout.demo", role="regional_coordinator")
    app.dependency_overrides[get_current_user] = lambda: rc
    csv_text = "\n".join(
        [
            "medicine,batch_number,quantity,expiry_date,daily_consumption",
            "MED-001,B-VALID,150,2027-12-31,12",
            "BadMed,B-BAD,10,2027-12-31,1",
        ]
    )
    try:
        # Strict mode rejects partial file
        r_strict = client.post(
            "/api/v1/inventory/import/confirm",
            json={
                "facility_id": "fac-1",
                "filename": "partial.csv",
                "file_content_base64": _b64(csv_text),
                "allow_partial": False,
            },
        )
        assert r_strict.status_code == 400

        # Partial mode persists valid row + consumption + import_jobs
        r_partial = client.post(
            "/api/v1/inventory/import/confirm",
            json={
                "facility_id": "fac-1",
                "filename": "partial.csv",
                "file_content_base64": _b64(csv_text),
                "allow_partial": True,
            },
        )
        assert r_partial.status_code == 201
        body = r_partial.json()
        assert body["status"] == "PARTIAL"
        assert body["imported_batches_count"] == 1
        assert body["imported_consumption_count"] == 1
        assert body["data_provenance"] == "facility_imported"
        assert any(t == "medicine_batches" for t, _ in inserted_tables)
        assert any(t == "consumption_records" for t, _ in inserted_tables)
    finally:
        app.dependency_overrides.clear()
