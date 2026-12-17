"""API router aggregator for ZeroOut v1 endpoints."""

from fastapi import APIRouter

from app.api.routers import intelligence, inventory, procurement, simulations, transfers

router = APIRouter(prefix="/api/v1")
router.include_router(intelligence.router, tags=["Intelligence"])
router.include_router(inventory.router, tags=["Inventory"])
router.include_router(transfers.router, tags=["Redistribution & Transfers"])
router.include_router(procurement.router, tags=["Procurement"])
router.include_router(simulations.router, tags=["Simulations & Cold-Chain"])
