"""Shared Gemini client for initial analysis and professional PDF generation."""
import logging
import httpx
from app.config import settings


async def generate_ai_response(system_prompt: str, user_prompt: str) -> str:
    base = settings.AI_BASE_URL.rstrip("/")
    if base != "https://generativelanguage.googleapis.com/v1beta" or settings.AI_MODEL != "gemini-3.1-flash-lite":
        raise ValueError("Check Gemini AI_BASE_URL and AI_MODEL in Backend/.env")
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 8192},
    }
    async with httpx.AsyncClient(timeout=settings.AI_TIMEOUT) as client:
        response = await client.post(
            f"{base}/models/{settings.AI_MODEL}:generateContent",
            headers={"x-goog-api-key": settings.AI_API_KEY},
            json=payload,
        )
    if response.is_error:
        logging.getLogger(__name__).warning("Gemini HTTP %s", response.status_code)
    response.raise_for_status()
    candidates = response.json().get("candidates") or []
    if not candidates or candidates[0].get("finishReason") != "STOP":
        raise ValueError("Gemini did not complete the response")
    parts = candidates[0].get("content", {}).get("parts", [])
    text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
    if not text:
        raise ValueError("Gemini returned no text")
    return text
