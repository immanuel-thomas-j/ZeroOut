"""Tests for multi-model LLM fallback chain and deterministic fallback in Decision Briefing."""

import asyncio
import httpx

from app.core.config import Settings
from app.engines.assistant import answer_decision_query


def test_assistant_falls_back_to_secondary_model_on_error(monkeypatch):
    called_models = []

    class FakeResponse:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def raise_for_status(self):
            if self.status_code >= 400:
                raise httpx.HTTPStatusError("err", request=None, response=self)

        def json(self):
            return self._payload

    async def fake_post(self, url, headers=None, json=None):
        model = json["model"]
        called_models.append(model)
        if model == "openai/gpt-oss-20b":
            return FakeResponse(429, {"error": "rate_limited"})
        return FakeResponse(200, {"choices": [{"message": {"content": "Fallback grounded briefing."}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

    settings = Settings(llm_api_key="gsk_test", llm_model="openai/gpt-oss-20b")
    res = asyncio.run(
        answer_decision_query(
            question="Which medicines are at risk?",
            predictions=[],
            expiry_items=[],
            proposals=[],
            procurement=[],
            settings=settings,
        )
    )
    assert called_models[:2] == ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
    assert res["mode"] == "llm_grounded:qwen/qwen3.8-27b"
    assert res["answer"] == "Fallback grounded briefing."
