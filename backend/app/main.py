"""ZeroOut — FastAPI Application Entrypoint."""

import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as v1_router
from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title="ZeroOut — Healthcare Supply Intelligence API",
    description="Predict. Prevent. Redistribute. Last-mile essential medicine supply-chain platform.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_origin,
        "https://zero-out-five.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(v1_router)


@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    """Attach timing and HTTP security headers on every response."""
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
    response.headers["X-Process-Time-Ms"] = str(elapsed_ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.api_route("/", methods=["GET", "HEAD"])
def root():
    """Root health endpoint for Render/cloud platform probes."""
    return {
        "status": "ok",
        "service": "ZeroOut",
        "health": "/api/v1/health",
        "docs": "/docs",
    }
