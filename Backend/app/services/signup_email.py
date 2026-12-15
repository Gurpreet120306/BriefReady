import smtplib
import ssl
from email.message import EmailMessage

from app.config import settings


def send_signup_code(recipient: str, code: str) -> None:
    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = recipient
    message["Subject"] = "Verify your BriefReady email"
    message.set_content(
        f"Your BriefReady verification code is {code}."
        "\n\nIt expires in 10 minutes."
    )

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
            smtp.login(
                settings.SMTP_USERNAME,
                settings.SMTP_PASSWORD.get_secret_value(),
            )
        smtp.send_message(message)
