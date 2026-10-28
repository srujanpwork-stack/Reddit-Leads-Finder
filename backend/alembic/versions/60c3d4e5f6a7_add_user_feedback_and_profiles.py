"""add user feedback and opportunity profile fields

Revision ID: 60c3d4e5f6a7
Revises: 50b2c3d4e5f6
Create Date: 2026-10-28 12:15:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '60c3d4e5f6a7'
down_revision = '50b2c3d4e5f6'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Add opportunity profile columns to user_service_profiles
    op.add_column('user_service_profiles', sa.Column('preferred_project_types', sa.JSON(), server_default='[]', nullable=True))
    op.add_column('user_service_profiles', sa.Column('excluded_project_types', sa.JSON(), server_default='[]', nullable=True))
    op.add_column('user_service_profiles', sa.Column('remote_preferences', sa.String(64), server_default='remote_only', nullable=True))
    op.add_column('user_service_profiles', sa.Column('preferred_engagement_types', sa.JSON(), server_default='["fixed_price","hourly_contract"]', nullable=True))

    # 2. Add feedback and outcome tracking columns to leads
    op.add_column('leads', sa.Column('user_feedback', sa.String(32), nullable=True))
    op.add_column('leads', sa.Column('feedback_reason', sa.String(64), nullable=True))
    op.add_column('leads', sa.Column('feedback_notes', sa.Text(), nullable=True))
    op.add_column('leads', sa.Column('outcome_status', sa.String(32), nullable=True))
    op.add_column('leads', sa.Column('outcome_updated_at', sa.DateTime(timezone=True), nullable=True))

    op.create_index('idx_leads_user_feedback', 'leads', ['user_id', 'user_feedback'])
    op.create_index('idx_leads_outcome_status', 'leads', ['user_id', 'outcome_status'])

    # 3. Create lead_feedback audit table
    op.create_table(
        'lead_feedback',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('lead_id', sa.Integer(), sa.ForeignKey('leads.id', ondelete='CASCADE'), nullable=False, index=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True),
        sa.Column('feedback', sa.String(32), nullable=False),
        sa.Column('outcome_status', sa.String(32), nullable=True),
        sa.Column('reason', sa.String(64), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
    )
    op.create_index('idx_lead_feedback_lead', 'lead_feedback', ['lead_id'])
    op.create_index('idx_lead_feedback_user', 'lead_feedback', ['user_id', 'feedback'])


def downgrade():
    op.drop_table('lead_feedback')
    op.drop_index('idx_leads_outcome_status', table_name='leads')
    op.drop_index('idx_leads_user_feedback', table_name='leads')
    op.drop_column('leads', 'outcome_updated_at')
    op.drop_column('leads', 'outcome_status')
    op.drop_column('leads', 'feedback_notes')
    op.drop_column('leads', 'feedback_reason')
    op.drop_column('leads', 'user_feedback')
    op.drop_column('user_service_profiles', 'preferred_engagement_types')
    op.drop_column('user_service_profiles', 'remote_preferences')
    op.drop_column('user_service_profiles', 'excluded_project_types')
    op.drop_column('user_service_profiles', 'preferred_project_types')
