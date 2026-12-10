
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


settings = Settings()
