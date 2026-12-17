import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)
BREVO_EMAIL_URL = "https://api.brevo.com/v3/smtp/email"


class EmailDeliveryError(Exception):
    """Brevo could not accept the verification email."""


def email_delivery_configured() -> bool:
    key = settings.BREVO_API_KEY
    return bool(key and key.get_secret_value().strip() and settings.BREVO_SENDER_EMAIL.strip())


async def send_signup_code(
    recipient: str, code: str, *, purpose: str = "verify your email",
) -> None:
    key = settings.BREVO_API_KEY
    if not key or not email_delivery_configured():
        raise EmailDeliveryError("Verification email is not configured.")

    message = {
        "sender": {
            "name": settings.BREVO_SENDER_NAME,
            "email": settings.BREVO_SENDER_EMAIL.strip(),
        },
        "to": [{"email": recipient}],
        "subject": "Your BriefReady verification code",
        "textContent": (
            f"Use this BriefReady code to {purpose}: {code}.\n\n"
            "It expires in 10 minutes."
        ),
    }

    await deliver_email(message)


async def deliver_email(message: dict) -> None:
    key = settings.BREVO_API_KEY
    if not key or not email_delivery_configured():
        raise EmailDeliveryError("Email delivery is not configured.")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                BREVO_EMAIL_URL,
                headers={"api-key": key.get_secret_value().strip()},
                json=message,
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as error:
        logger.warning("Brevo email request returned HTTP %s.", error.response.status_code)
        raise EmailDeliveryError("Brevo did not accept the email request.") from None
    except httpx.RequestError as error:
        logger.warning("Brevo email request failed (%s).", type(error).__name__)
        raise EmailDeliveryError("Could not reach Brevo.") from None
