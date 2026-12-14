"""Add api_services catalog and key/request service scope assignments.

Revision ID: 20261210_0002
Revises: 20261210_0001
Create Date: 2026-12-10 08:40:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261210_0002"
down_revision: Union[str, None] = "20261210_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "api_services",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False, server_default="general"),
        sa.Column("endpoint_prefix", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_api_services")),
    )
    op.create_index(op.f("ix_api_services_slug"), "api_services", ["slug"], unique=True)
    op.create_index(op.f("ix_api_services_is_active"), "api_services", ["is_active"], unique=False)

    op.create_table(
        "api_key_services",
        sa.Column("api_key_id", sa.Uuid(), nullable=False),
        sa.Column("service_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["api_key_id"], ["api_keys.id"], name=op.f("fk_api_key_services_api_key_id_api_keys"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["service_id"], ["api_services.id"], name=op.f("fk_api_key_services_service_id_api_services"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("api_key_id", "service_id", name=op.f("pk_api_key_services")),
    )

    op.create_table(
        "api_key_request_services",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("service_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["api_key_requests.id"],
            name=op.f("fk_api_key_request_services_request_id_api_key_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["service_id"],
            ["api_services.id"],
            name=op.f("fk_api_key_request_services_service_id_api_services"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("request_id", "service_id", name=op.f("pk_api_key_request_services")),
    )


def downgrade() -> None:
    op.drop_table("api_key_request_services")
    op.drop_table("api_key_services")
    op.drop_index(op.f("ix_api_services_is_active"), table_name="api_services")
    op.drop_index(op.f("ix_api_services_slug"), table_name="api_services")
    op.drop_table("api_services")
