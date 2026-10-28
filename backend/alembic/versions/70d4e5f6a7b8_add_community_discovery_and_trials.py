"""add community discovery, demand signals, and candidate trials

Revision ID: 70d4e5f6a7b8
Revises: 60c3d4e5f6a7
Create Date: 2026-10-28 17:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '70d4e5f6a7b8'
down_revision = '60c3d4e5f6a7'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Create demand_signals table
    op.create_table(
        'demand_signals',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('post_id', sa.Integer(), sa.ForeignKey('discovered_posts.id', ondelete='CASCADE'), nullable=True, index=True),
        sa.Column('lead_id', sa.Integer(), sa.ForeignKey('leads.id', ondelete='SET NULL'), nullable=True, index=True),
        sa.Column('community_source', sa.String(64), nullable=False, index=True),
        sa.Column('opportunity_class', sa.String(32), nullable=False, index=True),
        sa.Column('business_problem', sa.Text(), nullable=False),
        sa.Column('solution_category', sa.String(64), nullable=False, index=True),
        sa.Column('technologies_involved', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('customer_context', sa.Text(), nullable=True),
        sa.Column('buying_intent_evidence', sa.Text(), nullable=True),
        sa.Column('recurrence_count', sa.Integer(), server_default='1', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
    )
    op.create_index('idx_demand_signals_source_cat', 'demand_signals', ['community_source', 'solution_category'])

    # 2. Create candidate_communities table
    op.create_table(
        'candidate_communities',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('subreddit', sa.String(64), unique=True, nullable=False, index=True),
        sa.Column('discovery_rationale', sa.Text(), nullable=False),
        sa.Column('matched_solution_categories', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('status', sa.String(32), server_default='suggested', nullable=False, index=True),
        sa.Column('trial_posts_examined', sa.Integer(), server_default='0', nullable=False),
        sa.Column('trial_qualified_leads', sa.Integer(), server_default='0', nullable=False),
        sa.Column('direct_yield_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('emerging_yield_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('yield_per_100', sa.Float(), server_default='0.0', nullable=False, index=True),
        sa.Column('reliability_score', sa.Float(), server_default='100.0', nullable=False),
        sa.Column('freshness_score', sa.Float(), server_default='100.0', nullable=False),
        sa.Column('median_post_age_hours', sa.Float(), server_default='0.0', nullable=False),
        sa.Column('exploration_cost_units', sa.Integer(), server_default='0', nullable=False),
        sa.Column('last_trialed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('promoted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
    )
    op.create_index('idx_candidate_communities_status_yield', 'candidate_communities', ['status', 'yield_per_100'])

    # 3. Create community_trial_runs table
    op.create_table(
        'community_trial_runs',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('candidate_id', sa.Integer(), sa.ForeignKey('candidate_communities.id', ondelete='SET NULL'), nullable=True, index=True),
        sa.Column('subreddit', sa.String(64), nullable=False, index=True),
        sa.Column('sample_size', sa.Integer(), server_default='50', nullable=False),
        sa.Column('posts_retrieved', sa.Integer(), server_default='0', nullable=False),
        sa.Column('passed_prefilter', sa.Integer(), server_default='0', nullable=False),
        sa.Column('qualified_leads', sa.Integer(), server_default='0', nullable=False),
        sa.Column('class_a_direct_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('class_b_emerging_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('yield_per_100', sa.Float(), server_default='0.0', nullable=False),
        sa.Column('median_age_hours', sa.Float(), server_default='0.0', nullable=False),
        sa.Column('status', sa.String(32), server_default='completed', nullable=False),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('trial_summary', sa.JSON(), server_default='{}', nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
    )
    op.create_index('idx_trial_runs_sub_created', 'community_trial_runs', ['subreddit', 'created_at'])


def downgrade():
    op.drop_table('community_trial_runs')
    op.drop_table('candidate_communities')
    op.drop_table('demand_signals')
