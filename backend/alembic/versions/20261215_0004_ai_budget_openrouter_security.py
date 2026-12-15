"""Add AI USD budgets, Approval PIN security, OpenRouter provisioning, token cost metering, and tamper-evident audit logs.

Revision ID: 20261215_0004
Revises: 20261214_0003
Create Date: 2026-12-15 10:40:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261215_0004"
down_revision: Union[str, None] = "20261214_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Users: Approval PIN hash & brute-force lockout fields
    op.add_column("users", sa.Column("approval_pin_hash", sa.String(length=255), nullable=True))
    op.add_column("users", sa.Column("pin_failed_attempts", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("users", sa.Column("pin_locked_until", sa.DateTime(timezone=True), nullable=True))

    # 2. API Services: AI provider format & provisioning mode
    op.add_column("api_services", sa.Column("provider_type", sa.String(length=32), nullable=False, server_default="custom"))
    op.add_column("api_services", sa.Column("provisioning_mode", sa.String(length=32), nullable=False, server_default="gateway"))

    # 3. API Key Requests: Requested USD budget, reset period, provisioning mode
    op.add_column("api_key_requests", sa.Column("requested_budget_usd", sa.Float(), nullable=True))
    op.add_column("api_key_requests", sa.Column("budget_reset_period", sa.String(length=16), nullable=False, server_default="none"))
    op.add_column("api_key_requests", sa.Column("provisioning_mode", sa.String(length=32), nullable=False, server_default="gateway"))

    # 4. API Keys: USD budget cap, spend tracking, OpenRouter linkage, rate limit RPM
    op.add_column("api_keys", sa.Column("provisioning_mode", sa.String(length=32), nullable=False, server_default="gateway"))
    op.add_column("api_keys", sa.Column("external_provider", sa.String(length=32), nullable=True))
    op.add_column("api_keys", sa.Column("external_key_hash", sa.String(length=128), nullable=True))
    op.add_column("api_keys", sa.Column("budget_limit_usd", sa.Float(), nullable=True))
    op.add_column("api_keys", sa.Column("spent_usd", sa.Float(), nullable=False, server_default="0.0"))
    op.add_column("api_keys", sa.Column("budget_reset_period", sa.String(length=16), nullable=False, server_default="none"))
    op.add_column("api_keys", sa.Column("budget_period_start", sa.DateTime(timezone=True), nullable=True))
    op.add_column("api_keys", sa.Column("rate_limit_rpm", sa.Integer(), nullable=False, server_default="60"))
    op.create_index(op.f("ix_api_keys_external_key_hash"), "api_keys", ["external_key_hash"], unique=False)

    # 5. API Usage Logs: Token & USD cost metering
    op.add_column("api_usage_logs", sa.Column("service_slug", sa.String(length=64), nullable=True))
    op.add_column("api_usage_logs", sa.Column("model_name", sa.String(length=128), nullable=True))
    op.add_column("api_usage_logs", sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("api_usage_logs", sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("api_usage_logs", sa.Column("cost_usd", sa.Float(), nullable=False, server_default="0.0"))
    op.create_index(op.f("ix_api_usage_logs_service_slug"), "api_usage_logs", ["service_slug"], unique=False)

    # 6. Singleton Lab Security Policies & OpenRouter Provisioning Vault
    op.create_table(
        "lab_security_policies",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("require_approval_pin", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("lab_monthly_budget_cap_usd", sa.Float(), nullable=True, server_default="500.0"),
        sa.Column("max_manager_approval_usd", sa.Float(), nullable=False, server_default="50.0"),
        sa.Column("default_rate_limit_rpm", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("block_private_upstreams", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("budget_presets_json", sa.Text(), nullable=False, server_default="'[5, 10, 20, 50, 100]'"),
        sa.Column("openrouter_provisioning_key_enc", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lab_security_policies")),
    )

    # 7. Immutable SHA-256 Hash-Chained Security Audit Logs
    op.create_table(
        "security_audit_logs",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False, server_default="info"),
        sa.Column("target_type", sa.String(length=64), nullable=True),
        sa.Column("target_id", sa.String(length=128), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=256), nullable=True),
        sa.Column("details_json", sa.Text(), nullable=True),
        sa.Column("prev_hash", sa.String(length=64), nullable=False),
        sa.Column("entry_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name=op.f("fk_security_audit_logs_actor_id_users"), ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_security_audit_logs")),
    )
    op.create_index(op.f("ix_security_audit_logs_actor_id"), "security_audit_logs", ["actor_id"], unique=False)
    op.create_index(op.f("ix_security_audit_logs_action"), "security_audit_logs", ["action"], unique=False)
    op.create_index(op.f("ix_security_audit_logs_created_at"), "security_audit_logs", ["created_at"], unique=False)
    op.create_index(op.f("ix_security_audit_logs_entry_hash"), "security_audit_logs", ["entry_hash"], unique=True)


def downgrade() -> None:
    op.drop_index(op.f("ix_security_audit_logs_entry_hash"), table_name="security_audit_logs")
    op.drop_index(op.f("ix_security_audit_logs_created_at"), table_name="security_audit_logs")
    op.drop_index(op.f("ix_security_audit_logs_action"), table_name="security_audit_logs")
    op.drop_index(op.f("ix_security_audit_logs_actor_id"), table_name="security_audit_logs")
    op.drop_table("security_audit_logs")
    op.drop_table("lab_security_policies")

    op.drop_index(op.f("ix_api_usage_logs_service_slug"), table_name="api_usage_logs")
    op.drop_column("api_usage_logs", "cost_usd")
    op.drop_column("api_usage_logs", "output_tokens")
    op.drop_column("api_usage_logs", "input_tokens")
    op.drop_column("api_usage_logs", "model_name")
    op.drop_column("api_usage_logs", "service_slug")

    op.drop_index(op.f("ix_api_keys_external_key_hash"), table_name="api_keys")
    op.drop_column("api_keys", "rate_limit_rpm")
    op.drop_column("api_keys", "budget_period_start")
    op.drop_column("api_keys", "budget_reset_period")
    op.drop_column("api_keys", "spent_usd")
    op.drop_column("api_keys", "budget_limit_usd")
    op.drop_column("api_keys", "external_key_hash")
    op.drop_column("api_keys", "external_provider")
    op.drop_column("api_keys", "provisioning_mode")

    op.drop_column("api_key_requests", "provisioning_mode")
    op.drop_column("api_key_requests", "budget_reset_period")
    op.drop_column("api_key_requests", "requested_budget_usd")

    op.drop_column("api_services", "provisioning_mode")
    op.drop_column("api_services", "provider_type")

    op.drop_column("users", "pin_locked_until")
    op.drop_column("users", "pin_failed_attempts")
    op.drop_column("users", "approval_pin_hash")
