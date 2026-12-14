from __future__ import annotations

import enum
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class UserRole(str, enum.Enum):
    ADMIN = "admin"
    MANAGER = "manager"
    MEMBER = "member"


class RequestStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


api_key_services = Table(
    "api_key_services",
    Base.metadata,
    Column("api_key_id", Uuid(as_uuid=True), ForeignKey("api_keys.id", ondelete="CASCADE"), primary_key=True),
    Column("service_id", Uuid(as_uuid=True), ForeignKey("api_services.id", ondelete="CASCADE"), primary_key=True),
)

api_key_request_services = Table(
    "api_key_request_services",
    Base.metadata,
    Column(
        "request_id",
        Uuid(as_uuid=True),
        ForeignKey("api_key_requests.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column("service_id", Uuid(as_uuid=True), ForeignKey("api_services.id", ondelete="CASCADE"), primary_key=True),
)


class ApiService(Base):
    """Catalog of internal lab APIs, hardware gateways, and task scopes (e.g., GPU 1, Edge Device)."""

    __tablename__ = "api_services"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="general", server_default="general", nullable=False)
    endpoint_prefix: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )

    api_keys: Mapped[list["ApiKey"]] = relationship(
        "ApiKey", secondary=api_key_services, back_populates="services"
    )
    requests: Mapped[list["ApiKeyRequest"]] = relationship(
        "ApiKeyRequest", secondary=api_key_request_services, back_populates="services"
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    google_id: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    avatar_url: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    role: Mapped[UserRole] = mapped_column(
        SAEnum(UserRole, name="user_role", values_callable=lambda obj: [e.value for e in obj]),
        default=UserRole.MEMBER,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )

    owned_keys: Mapped[list["ApiKey"]] = relationship(
        "ApiKey", back_populates="owner", foreign_keys="ApiKey.owner_id"
    )
    created_keys: Mapped[list["ApiKey"]] = relationship(
        "ApiKey", back_populates="creator", foreign_keys="ApiKey.created_by"
    )
    managed_keys: Mapped[list["ApiKey"]] = relationship(
        "ApiKey", back_populates="manager", foreign_keys="ApiKey.managed_by"
    )
    submitted_requests: Mapped[list["ApiKeyRequest"]] = relationship(
        "ApiKeyRequest", back_populates="requester", foreign_keys="ApiKeyRequest.requester_id"
    )
    reviewed_requests: Mapped[list["ApiKeyRequest"]] = relationship(
        "ApiKeyRequest", back_populates="reviewer", foreign_keys="ApiKeyRequest.reviewed_by"
    )


class ApiKeyRequest(Base):
    __tablename__ = "api_key_requests"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    requester_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_name: Mapped[str] = mapped_column(String(255), nullable=False)
    purpose: Mapped[str] = mapped_column(Text, nullable=False)
    requested_expiry_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    status: Mapped[RequestStatus] = mapped_column(
        SAEnum(RequestStatus, name="request_status", values_callable=lambda obj: [e.value for e in obj]),
        default=RequestStatus.PENDING,
        index=True,
        nullable=False,
    )
    reviewed_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    review_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, server_default=func.now(), nullable=False
    )

    requester: Mapped["User"] = relationship(
        "User", back_populates="submitted_requests", foreign_keys=[requester_id]
    )
    reviewer: Mapped[Optional["User"]] = relationship(
        "User", back_populates="reviewed_requests", foreign_keys=[reviewed_by]
    )
    services: Mapped[list["ApiService"]] = relationship(
        "ApiService", secondary=api_key_request_services, back_populates="requests"
    )


class ApiKey(Base):
    __tablename__ = "api_keys"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    key_prefix: Mapped[str] = mapped_column(String(32), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    managed_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )

    owner: Mapped["User"] = relationship("User", back_populates="owned_keys", foreign_keys=[owner_id])
    creator: Mapped[Optional["User"]] = relationship(
        "User", back_populates="created_keys", foreign_keys=[created_by]
    )
    manager: Mapped[Optional["User"]] = relationship(
        "User", back_populates="managed_keys", foreign_keys=[managed_by]
    )
    services: Mapped[list["ApiService"]] = relationship(
        "ApiService", secondary=api_key_services, back_populates="api_keys"
    )
    usage_logs: Mapped[list["ApiUsageLog"]] = relationship(
        "ApiUsageLog", back_populates="api_key", cascade="all, delete-orphan"
    )


class ApiUsageLog(Base):
    __tablename__ = "api_usage_logs"
    __table_args__ = (Index("ix_api_usage_logs_key_timestamp", "api_key_id", "timestamp"),)

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True
    )
    api_key_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("api_keys.id", ondelete="CASCADE"), index=True, nullable=False
    )
    endpoint: Mapped[str] = mapped_column(String(512), nullable=False)
    method: Mapped[str] = mapped_column(String(16), nullable=False)
    status_code: Mapped[int] = mapped_column(Integer, nullable=False)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    response_time_ms: Mapped[float] = mapped_column(Float, nullable=False)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), index=True, nullable=False
    )

    api_key: Mapped["ApiKey"] = relationship("ApiKey", back_populates="usage_logs")
