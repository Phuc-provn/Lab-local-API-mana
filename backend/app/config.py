from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Internal Lab API Key Management System"
    database_url: str = "postgresql+asyncpg://lab_admin:change_me_strong_db_password@localhost:5432/lab_api_keys"

    jwt_secret: str = "replace_with_a_64_char_cryptographically_random_secret_key"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720
    vault_encryption_key: str = ""

    google_client_id: str = ""
    allowed_domains: str = ""
    allowed_emails: str = ""
    initial_admin_email: str = ""

    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    dev_auth_enabled: bool = False

    @property
    def allowed_domains_list(self) -> list[str]:
        return [d.strip().lower() for d in self.allowed_domains.split(",") if d.strip()]

    @property
    def allowed_emails_list(self) -> list[str]:
        return [e.strip().lower() for e in self.allowed_emails.split(",") if e.strip()]

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
