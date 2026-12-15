"""Add Reverse Proxy Gateway upstream configuration and encrypted secret vault to api_services.

Revision ID: 20261214_0003
Revises: 20261210_0002
Create Date: 2026-12-14 14:55:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261214_0003"
down_revision: Union[str, None] = "20261210_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("api_services", sa.Column("upstream_url", sa.String(length=512), nullable=True))
    op.add_column("api_services", sa.Column("upstream_auth_header", sa.String(length=128), nullable=True))
    op.add_column("api_services", sa.Column("upstream_auth_prefix", sa.String(length=64), nullable=True))
    op.add_column("api_services", sa.Column("upstream_auth_secret_enc", sa.Text(), nullable=True))
    op.add_column(
        "api_services",
        sa.Column("timeout_seconds", sa.Float(), nullable=False, server_default="30.0"),
    )


def downgrade() -> None:
    op.drop_column("api_services", "timeout_seconds")
    op.drop_column("api_services", "upstream_auth_secret_enc")
    op.drop_column("api_services", "upstream_auth_prefix")
    op.drop_column("api_services", "upstream_auth_header")
    op.drop_column("api_services", "upstream_url")
