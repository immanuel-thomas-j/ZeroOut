"""Tests for API authentication, role-based access control, and facility isolation."""

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

from app.api.routers import simulations as simulations_router
from app.api.routers import transfers as transfers_router
from app.core.security import CurrentUser, assert_facility_write_access, get_current_user
from app.main import app

client = TestClient(app)


def test_health_endpoint_accessible():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["service"] == "ZeroOut"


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


class _FakeTableQuery:
    def __init__(self, rows):
        self._rows = rows

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, *_args, **_kwargs):
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def execute(self):
        return type("Resp", (), {"data": self._rows})()


class _FakeSupabaseClient:
    def __init__(self, transfer_row):
        self._transfer_row = transfer_row

    def table(self, name):
        if name == "stock_transfers":
            return _FakeTableQuery([self._transfer_row] if self._transfer_row else [])
        return _FakeTableQuery([])


def test_facility_manager_cannot_propose_transfer_from_other_facility():
    fm = CurrentUser(
        user_id="u1",
        email="mgr@phc1.org",
        role="facility_manager",
        facility_id="fac-1",
    )
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        resp = client.post(
            "/api/v1/transfers",
            json={
                "source_facility_id": "fac-2",
                "destination_facility_id": "fac-1",
                "medicine_id": "med-1",
                "batch_id": "batch-1",
                "quantity": 10,
                "priority": "HIGH",
                "distance_km": 12.5,
                "estimated_transit_hours": 0.5,
                "justification": "Test cross-facility proposal",
            },
        )
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("action", ["DISPATCH", "CANCEL"])
def test_facility_manager_cannot_dispatch_or_cancel_other_facility_transfer(monkeypatch, action):
    fm = CurrentUser(
        user_id="u1",
        email="mgr@phc1.org",
        role="facility_manager",
        facility_id="fac-1",
    )
    fake_client = _FakeSupabaseClient(
        {
            "id": "tr-1",
            "source_facility_id": "fac-2",
            "destination_facility_id": "fac-1",
            "status": "APPROVED",
        }
    )
    monkeypatch.setattr(transfers_router, "require_supabase_admin", lambda: fake_client)
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        resp = client.post("/api/v1/transfers/tr-1/action", json={"action": action})
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_facility_manager_cannot_complete_other_destination_transfer(monkeypatch):
    fm = CurrentUser(
        user_id="u1",
        email="mgr@phc1.org",
        role="facility_manager",
        facility_id="fac-1",
    )
    fake_client = _FakeSupabaseClient(
        {
            "id": "tr-2",
            "source_facility_id": "fac-1",
            "destination_facility_id": "fac-2",
            "status": "IN_TRANSIT",
        }
    )
    monkeypatch.setattr(transfers_router, "require_supabase_admin", lambda: fake_client)
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        resp = client.post("/api/v1/transfers/tr-2/action", json={"action": "COMPLETE"})
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("action", ["APPROVE", "REJECT"])
def test_facility_manager_cannot_approve_or_reject_transfer(monkeypatch, action):
    fm = CurrentUser(
        user_id="u1",
        email="mgr@phc1.org",
        role="facility_manager",
        facility_id="fac-1",
    )
    fake_client = _FakeSupabaseClient(
        {
            "id": "tr-3",
            "source_facility_id": "fac-1",
            "destination_facility_id": "fac-2",
            "status": "PROPOSED",
        }
    )
    monkeypatch.setattr(transfers_router, "require_supabase_admin", lambda: fake_client)
    app.dependency_overrides[get_current_user] = lambda: fm
    try:
        resp = client.post("/api/v1/transfers/tr-3/action", json={"action": action})
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_security_headers_and_cors_block_untrusted_vercel_origin():
    resp = client.get("/api/v1/health", headers={"Origin": "https://evil-third-party.vercel.app"})
    assert resp.status_code == 200
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert resp.headers.get("access-control-allow-origin") != "https://evil-third-party.vercel.app"


def test_assistant_rate_limiter_returns_429(monkeypatch):
    simulations_router._assistant_requests.clear()
    monkeypatch.setattr(simulations_router, "_ASSISTANT_RATE_LIMIT", 2)
    with pytest.raises(HTTPException) as exc:
        simulations_router._enforce_assistant_rate_limit("rate-test-user")
        simulations_router._enforce_assistant_rate_limit("rate-test-user")
        simulations_router._enforce_assistant_rate_limit("rate-test-user")
    assert exc.value.status_code == 429
    simulations_router._assistant_requests.clear()


def test_stale_supabase_session_returns_401_with_cors(monkeypatch):
    from types import SimpleNamespace
    from app.core import security as security_mod
    from app.core.config import Settings

    class BrokenAuth:
        def get_user(self, _token: str):
            raise RuntimeError("Session from session_id claim in JWT does not exist")

    fake_client = SimpleNamespace(auth=BrokenAuth())
    monkeypatch.setattr(security_mod, "require_supabase_admin", lambda: fake_client)
    app.dependency_overrides[security_mod.get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co",
        supabase_service_role_key="test-service-key",
        supabase_jwt_secret="",
    )
    try:
        resp = client.get(
            "/api/v1/command-centre",
            headers={
                "Authorization": "Bearer stale-session-jwt",
                "Origin": "https://zero-out-five.vercel.app",
            },
        )
        assert resp.status_code == 401
        assert resp.headers.get("access-control-allow-origin") == "https://zero-out-five.vercel.app"
    finally:
        app.dependency_overrides.clear()
