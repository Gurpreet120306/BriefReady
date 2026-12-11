
import httpx

from app.config import settings
import logging


async def generate_ai_response(
    system_prompt: str,
    user_prompt: str
) -> str:

    headers = {
        "Authorization": f"Bearer {settings.AI_API_KEY}",
        "Content-Type": "application/json"
    }

    payload = {
        "model": settings.AI_MODEL,
        "messages": [
            {
                "role": "system",
                "content": system_prompt
            },
            {
                "role": "user",
                "content": user_prompt
            }
        ],
        "temperature": 0.1,
        "max_completion_tokens": 4096,
        "response_format": {
            "type": "json_object"
        }
    }

    async with httpx.AsyncClient(
        timeout=settings.AI_TIMEOUT
    ) as client:

        response = await client.post(
            f"{settings.AI_BASE_URL}/chat/completions",
            headers=headers,
            json=payload
        )
        if response.is_error:
            logging.getLogger(__name__).warning(
                "AI provider returned HTTP %s for model %s",
                response.status_code,
                settings.AI_MODEL,
            )
        response.raise_for_status()

        data = response.json()

        return data["choices"][0]["message"]["content"]
