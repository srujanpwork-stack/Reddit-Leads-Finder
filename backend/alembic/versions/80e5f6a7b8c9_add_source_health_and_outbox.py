"""add source health monitoring, decoupled pipeline stages, and observable notification outbox

Revision ID: 80e5f6a7b8c9
Revises: 70d4e5f6a7b8
Create Date: 2026-10-28 22:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '80e5f6a7b8c9'
down_revision = '70d4e5f6a7b8'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Source health metrics on source_scan_states
    op.add_column('source_scan_states', sa.Column('last_successful_request_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('source_scan_states', sa.Column('last_post_retrieved_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('source_scan_states', sa.Column('total_requests_count', sa.Integer(), server_default='0', nullable=False))
    op.add_column('source_scan_states', sa.Column('failed_requests_count', sa.Integer(), server_default='0', nullable=False))
    op.add_column('source_scan_states', sa.Column('rate_limit_events_count', sa.Integer(), server_default='0', nullable=False))
    op.add_column('source_scan_states', sa.Column('last_http_status', sa.Integer(), server_default='200', nullable=False))
    op.add_column('source_scan_states', sa.Column('oldest_post_timestamp', sa.DateTime(timezone=True), nullable=True))
    op.add_column('source_scan_states', sa.Column('newest_post_timestamp', sa.DateTime(timezone=True), nullable=True))
    op.add_column('source_scan_states', sa.Column('active_source_adapter', sa.String(64), server_default='reddit_oauth', nullable=False))
    op.add_column('source_scan_states', sa.Column('fallback_triggered', sa.Boolean(), server_default='0', nullable=False))
    op.add_column('source_scan_states', sa.Column('fallback_source', sa.String(64), nullable=True))
    op.add_column('source_scan_states', sa.Column('fallback_latency_ms', sa.Integer(), server_default='0', nullable=False))
    op.add_column('source_scan_states', sa.Column('stale_response_count', sa.Integer(), server_default='0', nullable=False))
    op.add_column('source_scan_states', sa.Column('metrics', sa.JSON(), server_default='{}', nullable=False))

    # 2. Idempotency & Observability columns on notification_outbox
    op.add_column('notification_outbox', sa.Column('idempotency_key', sa.String(128), nullable=True))
    op.add_column('notification_outbox', sa.Column('last_attempt_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('notification_outbox', sa.Column('backoff_factor', sa.Integer(), server_default='2', nullable=False))
    op.add_column('notification_outbox', sa.Column('status_history', sa.JSON(), server_default='[]', nullable=False))
    op.create_index('idx_notification_outbox_idempotency_key', 'notification_outbox', ['idempotency_key'], unique=True)

    # 3. Create source_health_logs table
    op.create_table(
        'source_health_logs',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('source_name', sa.String(64), nullable=False, index=True),
        sa.Column('adapter_used', sa.String(64), nullable=False),
        sa.Column('http_status', sa.Integer(), server_default='200', nullable=False),
        sa.Column('response_time_ms', sa.Integer(), server_default='0', nullable=False),
        sa.Column('posts_returned', sa.Integer(), server_default='0', nullable=False),
        sa.Column('new_posts_discovered', sa.Integer(), server_default='0', nullable=False),
        sa.Column('oldest_timestamp', sa.DateTime(timezone=True), nullable=True),
        sa.Column('newest_timestamp', sa.DateTime(timezone=True), nullable=True),
        sa.Column('cursor_in', sa.String(255), nullable=True),
        sa.Column('cursor_out', sa.String(255), nullable=True),
        sa.Column('is_stale', sa.Boolean(), server_default='0', nullable=False),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
    )
    op.create_index('idx_source_health_logs_source_time', 'source_health_logs', ['source_name', 'created_at'])


def downgrade():
    op.drop_table('source_health_logs')
    op.drop_index('idx_notification_outbox_idempotency_key', table_name='notification_outbox')
    op.drop_column('notification_outbox', 'status_history')
    op.drop_column('notification_outbox', 'backoff_factor')
    op.drop_column('notification_outbox', 'last_attempt_at')
    op.drop_column('notification_outbox', 'idempotency_key')

    op.drop_column('source_scan_states', 'metrics')
    op.drop_column('source_scan_states', 'stale_response_count')
    op.drop_column('source_scan_states', 'fallback_latency_ms')
    op.drop_column('source_scan_states', 'fallback_source')
    op.drop_column('source_scan_states', 'fallback_triggered')
    op.drop_column('source_scan_states', 'active_source_adapter')
    op.drop_column('source_scan_states', 'newest_post_timestamp')
    op.drop_column('source_scan_states', 'oldest_post_timestamp')
    op.drop_column('source_scan_states', 'last_http_status')
    op.drop_column('source_scan_states', 'rate_limit_events_count')
    op.drop_column('source_scan_states', 'failed_requests_count')
    op.drop_column('source_scan_states', 'total_requests_count')
    op.drop_column('source_scan_states', 'last_post_retrieved_at')
    op.drop_column('source_scan_states', 'last_successful_request_at')
