"""Tests for Cold-Chain Excursion Monitoring and GS1/EAN-13 Barcode Parsing."""

from datetime import date, timedelta
from app.engines.barcode import parse_gs1_barcode, validate_ean13
from app.engines.cold_chain import evaluate_cold_chain_reading


def test_cold_chain_excursion_quarantines_and_proposes_emergency_replacement():
    today = date(2026, 12, 1)
    facilities = {
        "phc": {"id": "phc", "name": "Rural PHC", "latitude": 12.72, "longitude": 77.28},
        "depot": {"id": "depot", "name": "Central Depot", "latitude": 12.97, "longitude": 77.59},
    }
    medicines = {
        "insulin": {"id": "insulin", "name": "Insulin Glargine", "requires_cold_chain": True},
        "paracetamol": {"id": "paracetamol", "name": "Paracetamol 500mg", "requires_cold_chain": False},
    }
    batches = [
        {
            "id": "b-ins-phc",
            "batch_number": "INS-PHC-1",
            "facility_id": "phc",
            "medicine_id": "insulin",
            "quantity_on_hand": 40,
            "reserved_quantity": 0,
            "expiry_date": (today + timedelta(days=120)).isoformat(),
            "status": "ACTIVE",
        },
        {
            "id": "b-para-phc",
            "batch_number": "PARA-PHC-1",
            "facility_id": "phc",
            "medicine_id": "paracetamol",
            "quantity_on_hand": 200,
            "reserved_quantity": 0,
            "expiry_date": (today + timedelta(days=120)).isoformat(),
            "status": "ACTIVE",
        },
        {
            "id": "b-ins-depot",
            "batch_number": "INS-DEPOT-1",
            "facility_id": "depot",
            "medicine_id": "insulin",
            "quantity_on_hand": 300,
            "reserved_quantity": 0,
            "expiry_date": (today + timedelta(days=180)).isoformat(),
            "status": "ACTIVE",
        },
    ]

    # Heat excursion at 11.5°C should ONLY quarantine Insulin (cold-chain), NOT Paracetamol
    res = evaluate_cold_chain_reading(
        facility_id="phc",
        facility_name="Rural PHC",
        temperature_c=11.5,
        duration_minutes=45,
        sensor_id="FRIDGE-01",
        batches=batches,
        medicines_by_id=medicines,
        facilities_by_id=facilities,
        reference_date=today,
    )
    assert res["is_excursion"] is True
    assert res["excursion_type"] == "HEAT_EXCURSION"
    assert len(res["quarantined_batches"]) == 1
    assert res["quarantined_batches"][0]["batch_id"] == "b-ins-phc"
    assert len(res["emergency_replacements"]) == 1
    assert res["emergency_replacements"][0]["source_facility_id"] == "depot"
    assert res["emergency_replacements"][0]["quantity"] == 40

    # Normal 4.2°C reading triggers zero quarantine
    ok_res = evaluate_cold_chain_reading(
        facility_id="phc",
        facility_name="Rural PHC",
        temperature_c=4.2,
        duration_minutes=15,
        sensor_id="FRIDGE-01",
        batches=batches,
        medicines_by_id=medicines,
        facilities_by_id=facilities,
        reference_date=today,
    )
    assert ok_res["is_excursion"] is False
    assert ok_res["quarantined_batches"] == []


def test_gs1_and_ean13_barcode_parsing():
    gs1 = parse_gs1_barcode("(01)08901234567893(17)270630(10)INS-2026-B9")
    assert gs1["gtin"] == "08901234567893"
    assert gs1["expiry_date"] == "2027-06-30"
    assert gs1["batch_number"] == "INS-2026-B9"

    # Valid EAN-13 checksum: 8901234567890
    assert validate_ean13("8901234567890") is True
    assert validate_ean13("8901234567893") is False
