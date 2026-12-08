"""Unified FastAPI v1 router aggregator for ZeroOut."""

from fastapi import APIRouter

from app.api.routers import intelligence, operations, simulations

router = APIRouter(prefix="/api/v1")
router.include_router(intelligence.router, tags=["Intelligence"])
router.include_router(operations.router, tags=["Operations"])
router.include_router(simulations.router, tags=["Simulations & Cold-Chain"])
