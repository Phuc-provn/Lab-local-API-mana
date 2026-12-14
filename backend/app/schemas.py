from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from app.models import RequestStatus, UserRole


# ---------------------------------------------------------------------------
# API Service / Resource Catalog Schemas
# ---------------------------------------------------------------------------
class ApiServiceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    category: str
    endpoint_prefix: str
    is_active: bool


class ApiServiceOut(ApiServiceSummary):
    description: Optional[str] = None
    created_at: datetime
    key_count: int = 0


class ApiServiceCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    slug: str = Field(..., min_length=2, max_length=64, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    category: str = Field(default="general", min_length=2, max_length=64)
    endpoint_prefix: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = Field(default=None, max_length=1000)


class ApiServiceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    category: Optional[str] = Field(default=None, min_length=2, max_length=64)
    endpoint_prefix: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = Field(default=None, max_length=1000)
    is_active: Optional[bool] = None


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


class ApiKeyUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    is_active: Optional[bool] = None
    managed_by: Optional[uuid.UUID] = None
    expires_at: Optional[datetime] = None
    clear_expiry: bool = False
    service_ids: Optional[list[uuid.UUID]] = None


class ApiKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    key_prefix: str
    owner_id: uuid.UUID
    created_by: Optional[uuid.UUID] = None
    managed_by: Optional[uuid.UUID] = None
    is_active: bool
    expires_at: Optional[datetime] = None
    last_used_at: Optional[datetime] = None
    created_at: datetime

    owner: UserSummary
    creator: Optional[UserSummary] = None
    manager: Optional[UserSummary] = None
    services: list[ApiServiceSummary] = Field(default_factory=list)
    is_expired: bool = False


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
    service_ids: list[uuid.UUID] = Field(default_factory=list)


class ApiKeyRequestApprove(BaseModel):
    key_name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    expiry_days: Optional[int] = Field(default=None, ge=1, le=3650)
    no_expiry: bool = False
    managed_by: Optional[uuid.UUID] = None
    review_note: Optional[str] = Field(default=None, max_length=1000)
    service_ids: Optional[list[uuid.UUID]] = None


class ApiKeyRequestReject(BaseModel):
    review_note: str = Field(..., min_length=3, max_length=1000)


class ApiKeyRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    requester_id: uuid.UUID
    project_name: str
    purpose: str
    requested_expiry_days: Optional[int] = None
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


class DailyUsagePoint(BaseModel):
    date: str
    requests: int
    errors: int
    avg_response_time_ms: float


class TopKeyStat(BaseModel):
    api_key_id: uuid.UUID
    key_name: str
    key_prefix: str
    owner_name: str
    owner_email: str
    request_count: int
    avg_response_time_ms: float


class TopMemberStat(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    key_count: int
    request_count: int


class AnalyticsOverviewOut(BaseModel):
    range_days: int
    kpis: DashboardKPIs
    requests_over_time: list[DailyUsagePoint]
    top_keys: list[TopKeyStat]
    top_members: list[TopMemberStat]
