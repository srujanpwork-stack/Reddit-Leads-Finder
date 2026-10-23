"""add_typesafe_jev_config

Revision ID: 27d6e875fce5
Revises: 3016fc3eabcb
Create Date: 2026-10-24 00:28:18.805042

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '27d6e875fce5'
down_revision: Union[str, Sequence[str], None] = '3016fc3eabcb'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('ai_provider_configs', sa.Column('typesafe_api_key_encrypted', sa.String(length=512), nullable=True))
    op.add_column('ai_provider_configs', sa.Column('use_jev_filtering', sa.Boolean(), server_default=sa.text('1'), nullable=False))
    op.add_column('ai_provider_configs', sa.Column('jev_model', sa.String(length=64), server_default='jev-latest', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('ai_provider_configs', 'jev_model')
    op.drop_column('ai_provider_configs', 'use_jev_filtering')
    op.drop_column('ai_provider_configs', 'typesafe_api_key_encrypted')
