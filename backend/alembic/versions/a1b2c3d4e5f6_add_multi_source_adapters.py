"""add multi-source adapters support to discovered_posts, leads, and user_keyword_rules

Revision ID: a1b2c3d4e5f6
Revises: 90f6a7b8c9d0
Create Date: 2026-10-29 00:15:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a1b2c3d4e5f6'
down_revision = '90f6a7b8c9d0'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('discovered_posts', sa.Column('source_type', sa.String(32), server_default='reddit', nullable=False))
    op.add_column('discovered_posts', sa.Column('external_id', sa.String(128), server_default='', nullable=False))
    op.create_index('idx_discovered_posts_source_type', 'discovered_posts', ['source_type'])
    op.create_index('idx_discovered_posts_external_id', 'discovered_posts', ['external_id'])

    op.add_column('leads', sa.Column('source_type', sa.String(32), server_default='reddit', nullable=False))
    op.create_index('idx_leads_source_type', 'leads', ['user_id', 'source_type'])

    op.add_column('user_keyword_rules', sa.Column('enabled_sources', sa.JSON(), server_default='["reddit", "hacker_news", "job_feed"]', nullable=False))


def downgrade():
    op.drop_column('user_keyword_rules', 'enabled_sources')
    op.drop_index('idx_leads_source_type', table_name='leads')
    op.drop_column('leads', 'source_type')
    op.drop_index('idx_discovered_posts_external_id', table_name='discovered_posts')
    op.drop_index('idx_discovered_posts_source_type', table_name='discovered_posts')
    op.drop_column('discovered_posts', 'external_id')
    op.drop_column('discovered_posts', 'source_type')
