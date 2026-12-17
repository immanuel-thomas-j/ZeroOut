"""Contextual AI Decision Assistant grounded in deterministic calculations."""

from typing import Any, Dict, List
import json
import httpx

from app.core.config import Settings
from app.schemas.domain import (
    ExpiryAnalysisItem,
    ProcurementRecommendation,
    RedistributionProposalItem,
    StockoutPrediction,
)


SUPPORTED_INDIAN_LANGUAGES: Dict[str, str] = {
    "en": "English",
    "hi": "Hindi (हिन्दी)",
    "ta": "Tamil (தமிழ்)",
    "te": "Telugu (తెలుగు)",
    "kn": "Kannada (ಕನ್ನಡ)",
    "ml": "Malayalam (മലയാളം)",
    "bn": "Bengali (বাংলা)",
    "mr": "Marathi (मराठी)",
    "gu": "Gujarati (ગુજરાતી)",
    "pa": "Punjabi (ਪੰਜਾਬੀ)",
    "or": "Odia (ଓଡ଼ିଆ)",
    "ur": "Urdu (اردو)",
    "as": "Assamese (অসমীয়া)",
}


def _build_deterministic_briefing(
    question: str,
    predictions: List[StockoutPrediction],
    expiry_items: List[ExpiryAnalysisItem],
    proposals: List[RedistributionProposalItem],
    procurement: List[ProcurementRecommendation],
    language: str = "en",
) -> Dict[str, Any]:
    """Produce a grounded, deterministic explanation when no external LLM key is configured."""
    critical = [p for p in predictions if p.risk_level == "CRITICAL"]
    high_risk = [p for p in predictions if p.risk_level == "HIGH"]
    near_expiry = [e for e in expiry_items if e.potential_wastage_units > 0 and e.expiry_status != "EXPIRED"]
    expired = [e for e in expiry_items if e.expiry_status == "EXPIRED"]

    q_lower = question.lower()
    sections: List[str] = []

    if any(k in q_lower for k in ("risk", "stockout", "critical", "shortage", "why", "priority", "action")):
        if critical or high_risk:
            top = (critical + high_risk)[:5]
            lines = [
                f"- **{p.medicine_name}** at **{p.facility_name}**: {p.risk_level} risk "
                f"({p.usable_stock} usable units, {p.days_of_stock or 0:.1f}d cover at "
                f"{p.forecast_daily_demand:.1f}/day; ROP {p.reorder_point:.0f} units)."
                for p in top
            ]
            sections.append(
                f"### Immediate Stockout Risks ({len(critical)} Critical, {len(high_risk)} High)\n"
                + "\n".join(lines)
            )
        else:
            sections.append("### Stockout Status\nNo facilities currently have CRITICAL or HIGH stockout risks.")

    if any(k in q_lower for k in ("transfer", "redistrib", "donor", "source", "feasible", "provide", "priority", "action")):
        if proposals:
            lines = [
                f"- Transfer **{p.quantity} units** of **{p.medicine_name}** (Batch `{p.batch_number}`) "
                f"from **{p.source_facility_name}** -> **{p.destination_facility_name}** "
                f"({p.distance_km} km, ~{p.estimated_transit_hours}h). Donor retains {p.donor_usable_after} units "
                f"(above safety stock {p.donor_safety_stock}); recipient coverage rises from "
                f"{p.recipient_days_before or 0:.1f}d to {p.recipient_days_after or 0:.1f}d."
                for p in proposals[:5]
            ]
            sections.append(f"### Feasible Smart Redistribution ({len(proposals)} proposals)\n" + "\n".join(lines))
        else:
            sections.append("### Redistribution\nNo feasible surplus-to-deficit transfers found within safety-stock constraints.")

    if any(k in q_lower for k in ("expir", "wastage", "fefo", "batch", "priority", "action")):
        if near_expiry or expired:
            lines = [
                f"- **{e.medicine_name}** (`{e.batch_number}`) at **{e.facility_name}**: "
                f"{e.days_until_expiry}d until expiry, {e.potential_wastage_units} excess units "
                f"(₹{e.potential_wastage_value_usd:,.2f} at risk; {e.redistributable_units} redistributable)."
                for e in (near_expiry + expired)[:5]
            ]
            sections.append(f"### Expiry & Wastage Watchlist\n" + "\n".join(lines))
        else:
            sections.append("### Expiry Watchlist\nNo batches are currently projected to expire before local consumption.")

    if any(k in q_lower for k in ("procur", "order", "buy", "supplier", "cost", "priority", "action")):
        active_po = [r for r in procurement if r.recommended_order_qty > 0]
        avoided = sum(r.avoided_purchase_qty for r in procurement)
        if active_po:
            lines = [
                f"- Order **{r.recommended_order_qty} units** of **{r.medicine_name}** for **{r.facility_name}** "
                f"from **{r.supplier_name}** (lead time {r.supplier_lead_time_days}d, est. ₹{r.estimated_cost_usd:,.2f}, "
                f"order by {r.recommended_order_date.isoformat()})."
                for r in active_po[:5]
            ]
            sections.append(
                f"### Procurement Requirements ({avoided} units avoided via redistribution)\n" + "\n".join(lines)
            )

    if not sections:
        sections.append(
            f"### Network Intelligence Summary\n"
            f"- **Critical stockouts:** {len(critical)} SKUs\n"
            f"- **High-risk SKUs:** {len(high_risk)} SKUs\n"
            f"- **Feasible redistribution proposals:** {len(proposals)}\n"
            f"- **Batches with projected wastage:** {len(near_expiry)}\n"
            f"- **Active procurement recommendations:** {len([r for r in procurement if r.recommended_order_qty > 0])}"
        )

    lang_code = (language or "en").strip().lower()
    lang_label = SUPPORTED_INDIAN_LANGUAGES.get(lang_code, "English")
    answer_text = "\n\n".join(sections)
    if lang_code != "en":
        answer_text = (
            f"*[{lang_label} — Deterministic fallback mode; configure LLM key for full translated prose]*\n\n"
            + answer_text
        )

    return {
        "answer": answer_text,
        "mode": "deterministic_engine",
        "language": lang_code,
        "evidence": {
            "critical_count": len(critical),
            "high_risk_count": len(high_risk),
            "proposals_count": len(proposals),
            "near_expiry_wastage_batches": len(near_expiry),
            "procurement_items_count": len([r for r in procurement if r.recommended_order_qty > 0]),
        },
    }


async def answer_decision_query(
    question: str,
    predictions: List[StockoutPrediction],
    expiry_items: List[ExpiryAnalysisItem],
    proposals: List[RedistributionProposalItem],
    procurement: List[ProcurementRecommendation],
    settings: Settings,
    language: str = "en",
) -> Dict[str, Any]:
    """
    Retrieve deterministic calculations as ground truth and optionally format via LLM.
    Falls back cleanly to deterministic briefing if no LLM key is configured.
    """
    lang_code = (language or "en").strip().lower()
    lang_label = SUPPORTED_INDIAN_LANGUAGES.get(lang_code, "English")

    deterministic = _build_deterministic_briefing(
        question=question,
        predictions=predictions,
        expiry_items=expiry_items,
        proposals=proposals,
        procurement=procurement,
        language=lang_code,
    )

    if not settings.llm_api_key:
        return deterministic

    # Grounded context payload (strictly computed facts, never fabricated)
    context_payload = {
        "critical_and_high_risk": [
            {
                "facility": p.facility_name,
                "medicine": p.medicine_name,
                "risk": p.risk_level,
                "usable_stock": p.usable_stock,
                "days_of_stock": p.days_of_stock,
                "forecast_daily": p.forecast_daily_demand,
                "reorder_point": p.reorder_point,
                "safety_stock": p.safety_stock,
            }
            for p in predictions
            if p.risk_level in ("CRITICAL", "HIGH")
        ][:12],
        "feasible_redistribution": [
            {
                "from": p.source_facility_name,
                "to": p.destination_facility_name,
                "medicine": p.medicine_name,
                "batch": p.batch_number,
                "qty": p.quantity,
                "donor_after": p.donor_usable_after,
                "donor_safety_stock": p.donor_safety_stock,
                "transit_hours": p.estimated_transit_hours,
            }
            for p in proposals[:10]
        ],
        "expiry_wastage_risk": [
            {
                "facility": e.facility_name,
                "medicine": e.medicine_name,
                "batch": e.batch_number,
                "days_until_expiry": e.days_until_expiry,
                "potential_wastage_units": e.potential_wastage_units,
                "redistributable_units": e.redistributable_units,
            }
            for e in expiry_items
            if e.potential_wastage_units > 0
        ][:10],
        "procurement_recommendations": [
            {
                "facility": r.facility_name,
                "medicine": r.medicine_name,
                "order_qty": r.recommended_order_qty,
                "avoided_qty": r.avoided_purchase_qty,
                "est_cost_usd": r.estimated_cost_usd,
                "order_by": r.recommended_order_date.isoformat(),
            }
            for r in procurement[:10]
        ],
    }

    lang_instruction = (
        f" Respond in {lang_label} using its native script while preserving exact medicine names, "
        "batch numbers, facility names, and numeric quantities accurately."
        if lang_code != "en"
        else ""
    )

    system_prompt = (
        "You are ZeroOut Decision Assistant for healthcare supply-chain operations. "
        "Answer ONLY using the verified deterministic JSON facts provided. Never invent quantities, "
        "batch numbers, or predictions. Explain clearly and concisely why items are at risk, "
        "which transfers are feasible without violating safety stock, and what actions to prioritize."
        + lang_instruction
    )

    fallback_models = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b", "allam-2-7b"]
    candidate_models: List[str] = []
    for m in [settings.llm_model, *fallback_models]:
        if m and m not in candidate_models:
            candidate_models.append(m)

    async with httpx.AsyncClient(timeout=20.0) as client:
        for model_name in candidate_models:
            try:
                resp = await client.post(
                    f"{settings.llm_api_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.llm_api_key}"},
                    json={
                        "model": model_name,
                        "temperature": 0.1,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {
                                "role": "user",
                                "content": f"Verified Facts:\n{json.dumps(context_payload)}\n\nQuestion: {question}",
                            },
                        ],
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                content = data["choices"][0]["message"]["content"]
                if content:
                    return {
                        "answer": content,
                        "mode": f"llm_grounded:{model_name}",
                        "language": lang_code,
                        "evidence": deterministic["evidence"],
                    }
            except Exception:
                continue

    return deterministic
