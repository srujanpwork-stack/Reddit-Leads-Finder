"""add opportunity classes and evidence status

Revision ID: 50b2c3d4e5f6
Revises: 40a1b2c3d4e5
Create Date: 2026-10-28 11:35:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '50b2c3d4e5f6'
down_revision: Union[str, None] = '40a1b2c3d4e5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Update leads table with opportunity_class, budget_status, deadline_status
    op.add_column('leads', sa.Column('opportunity_class', sa.String(length=16), server_default='direct', nullable=False))
    op.add_column('leads', sa.Column('budget_status', sa.String(length=16), server_default='unstated', nullable=False))
    op.add_column('leads', sa.Column('deadline_status', sa.String(length=16), server_default='unstated', nullable=False))
    
    op.create_index('idx_leads_opportunity_class', 'leads', ['opportunity_class'], unique=False)
    op.create_index('idx_leads_budget_status', 'leads', ['budget_status'], unique=False)

    # 2. Update telegram_configs with opportunity class notification preferences
    op.add_column('telegram_configs', sa.Column('notify_direct_opportunities', sa.Boolean(), server_default=sa.text('1'), nullable=False))
    op.add_column('telegram_configs', sa.Column('notify_emerging_opportunities', sa.Boolean(), server_default=sa.text('1'), nullable=False))
    op.add_column('telegram_configs', sa.Column('min_direct_score', sa.Integer(), server_default='50', nullable=False))
    op.add_column('telegram_configs', sa.Column('min_emerging_score', sa.Integer(), server_default='55', nullable=False))


def downgrade() -> None:
    op.drop_column('telegram_configs', 'min_emerging_score')
    op.drop_column('telegram_configs', 'min_direct_score')
    op.drop_column('telegram_configs', 'notify_emerging_opportunities')
    op.drop_column('telegram_configs', 'notify_direct_opportunities')

    op.drop_index('idx_leads_budget_status', table_name='leads')
    op.drop_index('idx_leads_opportunity_class', table_name='leads')
    op.drop_column('leads', 'deadline_status')
    op.drop_column('leads', 'budget_status')
    op.drop_column('leads', 'opportunity_class')
