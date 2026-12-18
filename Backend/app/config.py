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
    AI_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta"
    AI_MODEL: str = "gemini-3.1-flash-lite"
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
    FACEBOOK_APP_ID: str = ""
    FACEBOOK_APP_SECRET: SecretStr | None = None
    FACEBOOK_REDIRECT_URI: str = ""
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: SecretStr | None = None
    GITHUB_REDIRECT_URI: str = ""
    X_CLIENT_ID: str = ""
    X_CLIENT_SECRET: SecretStr | None = None
    X_REDIRECT_URI: str = ""
    OAUTH_SESSION_SECRET: str = ""
    DEV_FRONTEND_ORIGIN: str = ""
    DEMO_PASSWORD_REVEAL: bool = False

    OTP_SECRET: SecretStr | None = None
    BREVO_API_KEY: SecretStr | None = None
    BREVO_SENDER_EMAIL: str = ""
    BREVO_SENDER_NAME: str = "BriefReady"

    @property
    def trusted_frontend_origins(self) -> list[str]:
        origins = [self.FRONTEND_ORIGIN]
        if self.DEV_FRONTEND_ORIGIN:
            origins.append(self.DEV_FRONTEND_ORIGIN)
        return origins


settings = Settings()
