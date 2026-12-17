"""Authentication and multi-facility authorization guards."""

import hashlib
from threading import Lock
import time
from typing import Dict, Optional, Tuple
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app.core.config import Settings, get_settings, require_supabase_admin

bearer_scheme = HTTPBearer(auto_error=False)
_auth_cache_lock = Lock()
_auth_cache: Dict[str, Tuple[float, "CurrentUser"]] = {}
_AUTH_CACHE_TTL_SECONDS = 60.0


class CurrentUser(BaseModel):
    """Authenticated user context resolved from Supabase JWT + profile."""

    user_id: str
    email: str
    role: str
    facility_id: Optional[str] = None
    full_name: str = ""


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> CurrentUser:
    """Validate Supabase Bearer JWT and resolve the user's profile and permissions."""
    if not settings.is_supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase credentials are not configured on the backend.",
        )

    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token.",
        )

    token = credentials.credentials
    token_key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.monotonic()
    with _auth_cache_lock:
        cached = _auth_cache.get(token_key)
        if cached is not None and (now - cached[0]) < _AUTH_CACHE_TTL_SECONDS:
            return cached[1]

    payload: dict

    try:
        if settings.supabase_jwt_secret:
            payload = jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
        else:
            # Verify token directly with Supabase Auth when JWT secret is not set locally
            client = require_supabase_admin()
            user_resp = client.auth.get_user(token)
            if not user_resp or not user_resp.user:
                raise HTTPException(status_code=401, detail="Invalid authentication token.")
            payload = {
                "sub": user_resp.user.id,
                "email": user_resp.user.email or "",
            }
    except HTTPException:
        raise
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired session token: {exc}",
        ) from exc

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing subject claim.")

    client = require_supabase_admin()
    profile_res = (
        client.table("profiles")
        .select("id, email, full_name, role, facility_id, is_active")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )

    if not profile_res.data:
        raise HTTPException(status_code=403, detail="User profile not found.")

    profile = profile_res.data[0]
    if not profile.get("is_active", True):
        raise HTTPException(status_code=403, detail="User account is deactivated.")

    user_obj = CurrentUser(
        user_id=str(profile["id"]),
        email=profile.get("email", payload.get("email", "")),
        role=profile["role"],
        facility_id=str(profile["facility_id"]) if profile.get("facility_id") else None,
        full_name=profile.get("full_name", ""),
    )
    with _auth_cache_lock:
        if len(_auth_cache) > 512:
            _auth_cache.clear()
        _auth_cache[token_key] = (time.monotonic(), user_obj)
    return user_obj


def require_roles(*allowed_roles: str):
    """FastAPI dependency enforcing role-based access control."""

    def _checker(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' is not authorized for this operation.",
            )
        return user

    return _checker


def assert_facility_write_access(user: CurrentUser, target_facility_id: str | UUID) -> None:
    """Prevent facility managers from mutating another facility's inventory."""
    if user.role in ("regional_coordinator", "supply_admin"):
        return
    if user.role == "facility_manager" and user.facility_id == str(target_facility_id):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to modify another facility's inventory.",
    )
