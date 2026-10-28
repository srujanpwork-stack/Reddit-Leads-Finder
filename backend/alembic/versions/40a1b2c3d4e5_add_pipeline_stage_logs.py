"""add_pipeline_stage_logs_and_eval_labels

Revision ID: 40a1b2c3d4e5
Revises: 27d6e875fce5
Create Date: 2026-10-28 11:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '40a1b2c3d4e5'
down_revision: Union[str, Sequence[str], None] = '27d6e875fce5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'pipeline_stage_logs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('post_id', sa.Integer(), nullable=True),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('lead_id', sa.Integer(), nullable=True),
        sa.Column('stage', sa.String(length=64), nullable=False),
        sa.Column('status', sa.String(length=32), nullable=False),
        sa.Column('reason_code', sa.String(length=64), nullable=True),
        sa.Column('reason_details', sa.Text(), nullable=True),
        sa.Column('metrics', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['post_id'], ['discovered_posts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_pipeline_stage_logs_id', 'pipeline_stage_logs', ['id'])
    op.create_index('ix_pipeline_stage_logs_post_id', 'pipeline_stage_logs', ['post_id'])
    op.create_index('ix_pipeline_stage_logs_stage', 'pipeline_stage_logs', ['stage'])
    op.create_index('ix_pipeline_stage_logs_status', 'pipeline_stage_logs', ['status'])
    op.create_index('idx_pipeline_stage_logs_user_stage', 'pipeline_stage_logs', ['user_id', 'stage', 'status'])
    op.create_index('idx_pipeline_stage_logs_reason', 'pipeline_stage_logs', ['reason_code'])

    op.create_table(
        'post_eval_labels',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('post_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('label', sa.String(length=32), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('reviewer', sa.String(length=64), server_default='user', nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['post_id'], ['discovered_posts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('post_id', 'user_id', name='uq_post_eval_labels_post_user')
    )
    op.create_index('ix_post_eval_labels_id', 'post_eval_labels', ['id'])
    op.create_index('ix_post_eval_labels_post_id', 'post_eval_labels', ['post_id'])
    op.create_index('idx_post_eval_labels_label', 'post_eval_labels', ['label'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('post_eval_labels')
    op.drop_table('pipeline_stage_logs')
