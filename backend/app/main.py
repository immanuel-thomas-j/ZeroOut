"""ZeroOut — FastAPI Application Entrypoint."""

from fastapi import FastAPI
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
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(v1_router)


@app.api_route("/", methods=["GET", "HEAD"])
def root():
    """Root health endpoint for Render/cloud platform probes."""
    return {
        "status": "ok",
        "service": "ZeroOut",
        "health": "/api/v1/health",
        "docs": "/docs",
    }
