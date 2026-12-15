from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.models import RequestStatus, UserRole

BudgetResetPeriod = Literal["none", "daily", "weekly", "monthly"]
ProvisioningMode = Literal["gateway", "openrouter"]
ProviderType = Literal["openai", "anthropic", "gemini", "openrouter", "custom"]


# ---------------------------------------------------------------------------
# API Service / Resource Catalog & Gateway Schemas
# ---------------------------------------------------------------------------
class ApiServiceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    category: str
    provider_type: str = "custom"
    provisioning_mode: str = "gateway"
    endpoint_prefix: str
    is_active: bool


class ApiServiceOut(ApiServiceSummary):
    description: Optional[str] = None
    gateway_path: str
    has_upstream: bool = False
    upstream_url: Optional[str] = None
    upstream_auth_header: Optional[str] = None
    upstream_auth_prefix: Optional[str] = None
    has_upstream_secret: bool = False
    timeout_seconds: float = 30.0
    created_at: datetime
    key_count: int = 0


class ApiServiceCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    slug: str = Field(..., min_length=2, max_length=64, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    category: str = Field(default="general", min_length=2, max_length=64)
    provider_type: ProviderType = "custom"
    provisioning_mode: ProvisioningMode = "gateway"
    endpoint_prefix: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = Field(default=None, max_length=1000)
    upstream_url: Optional[str] = Field(default=None, max_length=512)
    upstream_auth_header: Optional[str] = Field(default=None, max_length=128)
    upstream_auth_prefix: Optional[str] = Field(default=None, max_length=64)
    upstream_auth_secret: Optional[str] = Field(default=None, max_length=1024)
    timeout_seconds: float = Field(default=30.0, ge=1.0, le=600.0)
    approval_pin: Optional[str] = Field(default=None, max_length=64)


class ApiServiceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    category: Optional[str] = Field(default=None, min_length=2, max_length=64)
    provider_type: Optional[ProviderType] = None
    provisioning_mode: Optional[ProvisioningMode] = None
    endpoint_prefix: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = Field(default=None, max_length=1000)
    is_active: Optional[bool] = None
    upstream_url: Optional[str] = Field(default=None, max_length=512)
    clear_upstream_url: bool = False
    upstream_auth_header: Optional[str] = Field(default=None, max_length=128)
    upstream_auth_prefix: Optional[str] = Field(default=None, max_length=64)
    upstream_auth_secret: Optional[str] = Field(default=None, max_length=1024)
    clear_upstream_secret: bool = False
    timeout_seconds: Optional[float] = Field(default=None, ge=1.0, le=600.0)
    approval_pin: Optional[str] = Field(default=None, max_length=64)


class UpstreamProbeOut(BaseModel):
    reachable: bool
    status_code: Optional[int] = None
    latency_ms: float
    detail: str


# ---------------------------------------------------------------------------
# User Schemas
# ---------------------------------------------------------------------------
class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    avatar_url: Optional[str] = None
    role: UserRole


class UserOut(UserSummary):
    google_id: str
    is_active: bool
    has_approval_pin: bool = False
    pin_locked_until: Optional[datetime] = None
    created_at: datetime
    owned_key_count: int = 0


class UserUpdate(BaseModel):
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None


# ---------------------------------------------------------------------------
# Auth Schemas
# ---------------------------------------------------------------------------
class GoogleAuthRequest(BaseModel):
    credential: str = Field(..., min_length=10, description="Google OAuth 2.0 ID token")


class DevLoginRequest(BaseModel):
    role: UserRole = UserRole.ADMIN
    email: Optional[str] = None
    full_name: Optional[str] = None


class AuthConfigOut(BaseModel):
    google_client_id: str
    allowed_domains: list[str]
    dev_auth_enabled: bool


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------------------------------------------------------------------------
# API Key Schemas
# ---------------------------------------------------------------------------
class ApiKeyCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    owner_id: uuid.UUID
    managed_by: Optional[uuid.UUID] = None
    expires_in_days: Optional[int] = Field(default=90, ge=1, le=3650)
    service_ids: list[uuid.UUID] = Field(default_factory=list)
    provisioning_mode: ProvisioningMode = "gateway"
    budget_limit_usd: Optional[float] = Field(default=None, ge=0.5, le=100000.0)
    budget_reset_period: BudgetResetPeriod = "none"
    rate_limit_rpm: int = Field(default=60, ge=1, le=10000)
    approval_pin: Optional[str] = Field(default=None, max_length=64)


class ApiKeyUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    is_active: Optional[bool] = None
    managed_by: Optional[uuid.UUID] = None
    expires_at: Optional[datetime] = None
    clear_expiry: bool = False
    service_ids: Optional[list[uuid.UUID]] = None
    rate_limit_rpm: Optional[int] = Field(default=None, ge=1, le=10000)


class ApiKeyTopUpRequest(BaseModel):
    add_usd: Optional[float] = Field(default=None, gt=0.0, le=50000.0)
    new_limit_usd: Optional[float] = Field(default=None, ge=0.5, le=100000.0)
    budget_reset_period: Optional[BudgetResetPeriod] = None
    note: Optional[str] = Field(default=None, max_length=500)
    approval_pin: Optional[str] = Field(default=None, max_length=64)


class ApiKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    key_prefix: str
    owner_id: uuid.UUID
    created_by: Optional[uuid.UUID] = None
    managed_by: Optional[uuid.UUID] = None
    provisioning_mode: str = "gateway"
    external_provider: Optional[str] = None
    budget_limit_usd: Optional[float] = None
    spent_usd: float = 0.0
    remaining_usd: Optional[float] = None
    budget_reset_period: str = "none"
    rate_limit_rpm: int = 60
    is_active: bool
    expires_at: Optional[datetime] = None
    last_used_at: Optional[datetime] = None
    created_at: datetime

    owner: UserSummary
    creator: Optional[UserSummary] = None
    manager: Optional[UserSummary] = None
    services: list[ApiServiceSummary] = Field(default_factory=list)
    is_expired: bool = False
    is_budget_exceeded: bool = False


class ApiKeyCreatedResponse(BaseModel):
    api_key: ApiKeyOut
    raw_key: str = Field(..., description="Plaintext API key returned only once upon creation")


# ---------------------------------------------------------------------------
# API Key Request Schemas
# ---------------------------------------------------------------------------
class ApiKeyRequestCreate(BaseModel):
    project_name: str = Field(..., min_length=2, max_length=255)
    purpose: str = Field(..., min_length=5, max_length=2000)
    requested_expiry_days: Optional[int] = Field(default=90, ge=1, le=3650)
    requested_budget_usd: Optional[float] = Field(default=10.0, ge=0.5, le=100000.0)
    budget_reset_period: BudgetResetPeriod = "none"
    provisioning_mode: ProvisioningMode = "gateway"
    service_ids: list[uuid.UUID] = Field(default_factory=list)


class ApiKeyRequestApprove(BaseModel):
    key_name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    expiry_days: Optional[int] = Field(default=None, ge=1, le=3650)
    no_expiry: bool = False
    managed_by: Optional[uuid.UUID] = None
    review_note: Optional[str] = Field(default=None, max_length=1000)
    service_ids: Optional[list[uuid.UUID]] = None
    provisioning_mode: Optional[ProvisioningMode] = None
    budget_limit_usd: Optional[float] = Field(default=None, ge=0.5, le=100000.0)
    no_budget_limit: bool = False
    budget_reset_period: Optional[BudgetResetPeriod] = None
    rate_limit_rpm: Optional[int] = Field(default=None, ge=1, le=10000)
    approval_pin: Optional[str] = Field(default=None, max_length=64)


class ApiKeyRequestReject(BaseModel):
    review_note: str = Field(..., min_length=3, max_length=1000)


class ApiKeyRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    requester_id: uuid.UUID
    project_name: str
    purpose: str
    requested_expiry_days: Optional[int] = None
    requested_budget_usd: Optional[float] = None
    budget_reset_period: str = "none"
    provisioning_mode: str = "gateway"
    status: RequestStatus
    reviewed_by: Optional[uuid.UUID] = None
    review_note: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    requester: UserSummary
    reviewer: Optional[UserSummary] = None
    services: list[ApiServiceSummary] = Field(default_factory=list)


class ApiKeyRequestApprovedResponse(BaseModel):
    request: ApiKeyRequestOut
    api_key: ApiKeyOut
    raw_key: str = Field(..., description="Plaintext API key returned only once upon approval")


# ---------------------------------------------------------------------------
# Security Policy, Approval PIN, OpenRouter & Audit Log Schemas
# ---------------------------------------------------------------------------
class SetApprovalPinRequest(BaseModel):
    current_pin: Optional[str] = Field(default=None, max_length=64)
    new_pin: str = Field(..., min_length=6, max_length=64)


class SecurityPolicyOut(BaseModel):
    require_approval_pin: bool
    lab_monthly_budget_cap_usd: Optional[float] = None
    max_manager_approval_usd: float
    default_rate_limit_rpm: int
    block_private_upstreams: bool
    budget_presets: list[float]
    has_openrouter_key: bool
    monthly_spend_usd: float
    updated_at: datetime


class SecurityPolicyUpdate(BaseModel):
    require_approval_pin: Optional[bool] = None
    lab_monthly_budget_cap_usd: Optional[float] = Field(default=None, ge=1.0, le=1000000.0)
    clear_monthly_cap: bool = False
    max_manager_approval_usd: Optional[float] = Field(default=None, ge=1.0, le=100000.0)
    default_rate_limit_rpm: Optional[int] = Field(default=None, ge=1, le=10000)
    block_private_upstreams: Optional[bool] = None
    budget_presets: Optional[list[float]] = None
    openrouter_provisioning_key: Optional[str] = Field(default=None, max_length=1024)
    clear_openrouter_key: bool = False
    approval_pin: Optional[str] = Field(default=None, max_length=64)


class OpenRouterCreditsOut(BaseModel):
    configured: bool
    total_credits_usd: float = 0.0
    total_usage_usd: float = 0.0
    remaining_usd: float = 0.0


class OpenRouterSyncOut(BaseModel):
    synced_keys: int
    total_openrouter_spend_usd: float


class SecurityAuditLogOut(BaseModel):
    id: int
    actor_email: Optional[str] = None
    action: str
    severity: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    ip_address: Optional[str] = None
    details: Optional[dict] = None
    entry_hash: str
    created_at: datetime


class PaginatedAuditLogsOut(BaseModel):
    items: list[SecurityAuditLogOut]
    total: int
    limit: int
    offset: int


class AuditChainVerifyOut(BaseModel):
    intact: bool
    total_records: int
    first_corrupted_id: Optional[int] = None


class BillingAlertOut(BaseModel):
    service_slug: str
    service_name: str
    provider_type: str
    billing_url: Optional[str] = None
    upstream_status: int
    error_summary: str
    occurrences: int
    last_seen_at: datetime


# ---------------------------------------------------------------------------
# Usage Logs & Analytics Schemas
# ---------------------------------------------------------------------------
class ApiUsageLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    api_key_id: uuid.UUID
    api_key_name: str
    api_key_prefix: str
    owner_name: str
    endpoint: str
    method: str
    status_code: int
    ip_address: Optional[str] = None
    response_time_ms: float
    service_slug: Optional[str] = None
    model_name: Optional[str] = None
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    timestamp: datetime


class PaginatedUsageLogsOut(BaseModel):
    items: list[ApiUsageLogOut]
    total: int
    limit: int
    offset: int


class DashboardKPIs(BaseModel):
    total_active_keys: int
    total_keys: int
    total_requests_today: int
    avg_response_time_ms: float
    pending_requests: int
    error_rate_percent: float
    total_spend_month_usd: float = 0.0
    lab_monthly_budget_cap_usd: Optional[float] = None
    total_tokens_period: int = 0


class DailyUsagePoint(BaseModel):
    date: str
    requests: int
    errors: int
    avg_response_time_ms: float
    cost_usd: float = 0.0


class TopKeyStat(BaseModel):
    api_key_id: uuid.UUID
    key_name: str
    key_prefix: str
    owner_name: str
    owner_email: str
    request_count: int
    avg_response_time_ms: float
    spent_usd: float = 0.0


class TopMemberStat(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    key_count: int
    request_count: int
    spent_usd: float = 0.0


class AnalyticsOverviewOut(BaseModel):
    range_days: int
    kpis: DashboardKPIs
    requests_over_time: list[DailyUsagePoint]
    top_keys: list[TopKeyStat]
    top_members: list[TopMemberStat]
