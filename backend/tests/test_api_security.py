"""Tests for API authentication, role-based access control, and facility isolation."""

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

from app.core.security import CurrentUser, assert_facility_write_access
from app.main import app

client = TestClient(app)


def test_health_endpoint_accessible():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["service"] == "MEDIPULSE AI"


def test_protected_routes_require_auth():
    resp = client.get("/api/v1/command-centre")
    assert resp.status_code in (401, 503)


def test_facility_manager_cannot_modify_other_facility():
    fm = CurrentUser(
        user_id="u1",
        email="mgr@phc1.org",
        role="facility_manager",
        facility_id="fac-1",
    )
    # Allowed on own facility
    assert_facility_write_access(fm, "fac-1")

    # Blocked on another facility
    with pytest.raises(HTTPException) as exc:
        assert_facility_write_access(fm, "fac-2")
    assert exc.value.status_code == 403


def test_regional_coordinator_can_access_any_facility():
    rc = CurrentUser(
        user_id="u2",
        email="coord@region.org",
        role="regional_coordinator",
        facility_id=None,
    )
    assert_facility_write_access(rc, "fac-1")
    assert_facility_write_access(rc, "fac-2")
