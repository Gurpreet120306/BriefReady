from pydantic import SecretStr

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):

    # Application
    APP_NAME: str = "BriefReady"
    APP_VERSION: str = "1.0.0"

    # Database
    MONGODB_URI: str
    MONGODB_DB: str = "briefready"

    # AI Engine
    AI_API_KEY: str
    AI_BASE_URL: str = "https://api.groq.com/openai/v1"
    AI_MODEL: str = "openai/gpt-oss-20b"
    AI_TIMEOUT: int = 60

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )
    # Authentication
    FRONTEND_ORIGIN: str = "http://localhost:5173"
    AUTH_COOKIE_SECURE: bool = True
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = ""
    OAUTH_SESSION_SECRET: str = ""
    DEV_FRONTEND_ORIGIN: str = ""

    OTP_SECRET: SecretStr | None = None
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: SecretStr | None = None
    SMTP_FROM: str = ""

    @property
    def trusted_frontend_origins(self) -> list[str]:
        origins = [self.FRONTEND_ORIGIN]
        if self.DEV_FRONTEND_ORIGIN:
            origins.append(self.DEV_FRONTEND_ORIGIN)
        return origins


settings = Settings()
