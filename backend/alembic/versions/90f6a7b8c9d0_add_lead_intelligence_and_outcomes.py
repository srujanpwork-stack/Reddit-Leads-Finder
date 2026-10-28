"""add lead intelligence and outcomes columns to leads table

Revision ID: 90f6a7b8c9d0
Revises: 80e5f6a7b8c9
Create Date: 2026-10-28 23:40:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '90f6a7b8c9d0'
down_revision = '80e5f6a7b8c9'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('leads', sa.Column('client_approach', sa.JSON(), server_default='{}', nullable=False))
    op.add_column('leads', sa.Column('extracted_problem', sa.Text(), nullable=True))
    op.add_column('leads', sa.Column('potential_solution', sa.Text(), nullable=True))
    op.add_column('leads', sa.Column('technologies_involved', sa.JSON(), server_default='[]', nullable=False))
    op.add_column('leads', sa.Column('approach_pitch_type', sa.String(64), nullable=True))
    op.create_index('idx_leads_approach_pitch_type', 'leads', ['user_id', 'approach_pitch_type'])


def downgrade():
    op.drop_index('idx_leads_approach_pitch_type', table_name='leads')
    op.drop_column('leads', 'approach_pitch_type')
    op.drop_column('leads', 'technologies_involved')
    op.drop_column('leads', 'potential_solution')
    op.drop_column('leads', 'extracted_problem')
    op.drop_column('leads', 'client_approach')
