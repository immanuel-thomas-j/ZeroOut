"""Validation and edge-case tests for ZeroOut API request schemas and endpoints."""

from datetime import date

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

from app.core.security import CurrentUser, get_current_user
from app.main import app
from app.schemas.domain import (
    ColdChainTelemetryRequest,
    CreateTransferRequest,
    ReceiveBatchRequest,
    WhatIfSimulationRequest,
)


def test_receive_batch_rejects_expiry_not_after_manufactured_date():
    """Receiving a batch whose expiry_date <= manufactured_date must fail with HTTP 400."""
    coord = CurrentUser(
        user_id="coord-test",
        email="coord@zeroout.org",
        role="regional_coordinator",
        facility_id=None,
    )
    app.dependency_overrides[get_current_user] = lambda: coord
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/v1/inventory/receive-batch",
            json={
                "facility_id": "fac-1",
                "medicine_id": "med-1",
                "batch_number": "BATCH-INVALID-01",
                "manufactured_date": "2026-06-01",
                "expiry_date": "2026-06-01",
                "quantity": 50,
            },
        )
        assert resp.status_code == 400
        assert "Expiry date must be after manufactured date" in resp.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_create_transfer_rejects_non_positive_quantity():
    """Transfer quantity must be strictly positive."""
    with pytest.raises(ValidationError):
        CreateTransferRequest(
            source_facility_id="fac-1",
            destination_facility_id="fac-2",
            medicine_id="med-1",
            batch_id="batch-1",
            quantity=0,
            distance_km=12.5,
            estimated_transit_hours=1.5,
            justification="Urgent stockout cover",
        )


def test_simulator_bounds_reject_out_of_range_multiplier():
    """What-if simulation demand_multiplier must stay within [0.1, 5.0]."""
    with pytest.raises(ValidationError):
        WhatIfSimulationRequest(demand_multiplier=10.0)


def test_cold_chain_telemetry_bounds_reject_extreme_temperature():
    """Cold-chain sensor readings outside [-30, 50] C must be rejected."""
    with pytest.raises(ValidationError):
        ColdChainTelemetryRequest(facility_id="fac-1", temperature_c=75.0)


def test_receive_batch_schema_accepts_valid_payload():
    """Valid ReceiveBatchRequest passes schema validation."""
    req = ReceiveBatchRequest(
        facility_id="fac-1",
        medicine_id="med-1",
        batch_number="INS-2026-A",
        manufactured_date=date(2026, 1, 1),
        expiry_date=date(2027, 1, 1),
        quantity=100,
    )
    assert req.quantity == 100
