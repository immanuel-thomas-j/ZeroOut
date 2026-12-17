"""Unit tests for multilingual Indian language assistant and expanded NLEM 2022 catalogue."""

import asyncio
from datetime import date, timedelta

from app.core.config import Settings
from app.engines.assistant import SUPPORTED_INDIAN_LANGUAGES, answer_decision_query
from app.engines.nlem_catalogue import query_nlem_catalogue
from app.schemas.domain import StockoutPrediction


def test_assistant_supports_indian_languages_in_deterministic_fallback() -> None:
    pred = StockoutPrediction(
        facility_id="fac-1",
        facility_name="Ramanagara Rural PHC",
        medicine_id="med-1",
        medicine_name="Amoxicillin 500mg",
        sku_code="MED-001",
        on_hand=20,
        reserved_stock=0,
        usable_stock=20,
        forecast_daily_demand=10.0,
        demand_std_dev=1.5,
        demand_cv=0.15,
        supplier_lead_time_days=4,
        days_of_stock=2.0,
        safety_stock=50,
        reorder_point=120,
        risk_level="CRITICAL",
        predicted_stockout_date=date.today() + timedelta(days=2),
        explanation="Test critical stockout risk",
    )
    settings = Settings(llm_api_key="")
    res = asyncio.run(
        answer_decision_query(
            question="Which medicines are at critical stockout risk?",
            predictions=[pred],
            expiry_items=[],
            proposals=[],
            procurement=[],
            settings=settings,
            language="hi",
        )
    )
    assert res["language"] == "hi"
    assert "Hindi" in res["answer"]
    assert "ta" in SUPPORTED_INDIAN_LANGUAGES
    assert "te" in SUPPORTED_INDIAN_LANGUAGES
    assert "kn" in SUPPORTED_INDIAN_LANGUAGES


def test_nlem_catalogue_includes_expanded_indian_medicines() -> None:
    catalogue = query_nlem_catalogue()
    assert catalogue["count"] >= 34
    names = {item["generic_name"] for item in catalogue["items"]}
    assert "Cefixime" in names
    assert "Pantoprazole" in names
    assert "Rabies Vaccine (Purified Vero Cell)" in names
