"""Admin schema — `docs/api/admin.md`."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.feature import WeatherMetric
from app.schemas.storage import AttachmentLibraryItem, AvatarApplyRequest
from app.schemas.trip import MAX_TRIP_DAYS, MAX_TRIP_DAYS_MESSAGE


class AdminUserSummary(BaseModel):
    """목록용 — email은 마스킹 응답."""

    user_id: uuid.UUID
    email_masked: str
    nickname: str | None
    status: Literal[
        "pending_verification",
        "pending_profile",
        "active",
        "disabled",
        "pending_delete",
        "deleted",
    ]
    roles: list[Literal["user", "admin", "operator", "cpo"]]
    email_verified_at: datetime | None
    created_at: datetime


class AdminAuditEntry(BaseModel):
    log_id: int
    actor_user_id: uuid.UUID
    action: str
    resource_type: str
    resource_id: str | None
    access_reason: str | None
    target_pii_fields: list[str] | None
    prev_hash: str
    content_hash: str
    occurred_at: datetime


class AdminLocationAuditEntry(BaseModel):
    log_id: int
    user_id: uuid.UUID
    occurred_at: datetime
    endpoint: str
    purpose: str
    lat_masked: str | None
    lng_masked: str | None
    request_id: uuid.UUID
    ip_hash: str
    prev_hash: str
    content_hash: str


class AdminApiCallEntry(BaseModel):
    """`ops_console.ops_call_log` 한 행(common ops console §4.8 호출 기록)의 관리자 목록 투영."""

    log_id: str  # call_id(`c_<hex>`)
    provider: str  # target
    endpoint: str  # 가린 URL
    status_code: int | None
    latency_ms: int | None
    error_class: str | None
    error_message: str | None
    request_id: str | None  # UUID v4/v7 또는 ULID(M4.1)
    occurred_at: datetime


class AdminStatsSeriesBucket(BaseModel):
    bucket_start: datetime
    users_created: int = 0
    trips_created: int = 0
    api_calls: int = 0
    api_failures: int = 0


class AdminStatsLoadSnapshot(BaseModel):
    cpu_count: int | None = None
    load_1m: float | None = None
    load_5m: float | None = None
    load_15m: float | None = None


class AdminStatsCapacitySnapshot(BaseModel):
    attachments_total_bytes: int = 0
    attachments_count: int = 0
    trip_attachment_quota_bytes: int | None = None
    user_attachment_quota_bytes: int | None = None
    attachment_max_upload_bytes: int | None = None
    avatar_max_upload_bytes: int | None = None
    users_with_quota_override: int = 0
    disk_total_bytes: int | None = None
    disk_used_bytes: int | None = None
    disk_free_bytes: int | None = None


class AdminStatsOverview(BaseModel):
    generated_at: datetime
    users_total: int
    users_24h: int
    users_pending_verification: int
    trips_total: int
    trips_active: int
    pois_total: int
    email_queue_pending: int
    api_calls_24h: int
    api_calls_failed_24h: int
    api_failure_rate_pct: float
    api_latency_p95_ms: int | None = None
    features_by_kind: dict[str, int] = Field(default_factory=dict)
    etl_last_24h: dict[str, int] = Field(default_factory=lambda: {"success": 0, "failed": 0})
    series_24h: list[AdminStatsSeriesBucket] = Field(default_factory=list)
    load: AdminStatsLoadSnapshot = Field(default_factory=AdminStatsLoadSnapshot)
    capacity: AdminStatsCapacitySnapshot = Field(default_factory=AdminStatsCapacitySnapshot)


AdminSystemStatus = Literal["ok", "degraded", "down", "unknown"]


class AdminSystemServiceStatus(BaseModel):
    key: str
    label: str
    status: AdminSystemStatus
    message: str | None = None
    latency_ms: int | None = None


class AdminSystemSummary(BaseModel):
    generated_at: datetime
    services: list[AdminSystemServiceStatus]


class AdminDockerContainerStatus(BaseModel):
    container_id: str
    name: str
    image: str
    state: str
    status: str
    health: str | None = None
    compose_project: str | None = None
    compose_service: str | None = None


class AdminSystemDetail(BaseModel):
    generated_at: datetime
    dependencies: list[AdminSystemServiceStatus]
    docker: AdminSystemServiceStatus
    containers: list[AdminDockerContainerStatus] = Field(default_factory=list)


class AdminEtlDefinitionAsset(BaseModel):
    key: str
    group_name: str | None = None
    description: str | None = None


class AdminEtlDefinitionJob(BaseModel):
    name: str
    trigger: str
    description: str | None = None
    asset_keys: list[str] = Field(default_factory=list)


class AdminEtlDefinitionSchedule(BaseModel):
    name: str
    job_name: str
    cron_schedule: str
    execution_timezone: str | None = None
    status: str = "configured"


class AdminEtlDefinitionSensor(BaseModel):
    name: str
    job_name: str | None = None
    status: str = "configured"


class AdminEmailOutboxTemplateSummary(BaseModel):
    template: str
    total: int = 0
    pending: int = 0
    sent: int = 0
    delivered: int = 0
    delivery_delayed: int = 0
    failed: int = 0
    bounced: int = 0
    complained: int = 0
    suppressed: int = 0
    failure_count: int = 0
    failure_rate: float = 0.0


class AdminEmailOutboxSummary(BaseModel):
    total: int = 0
    pending_total: int = 0
    pending_due: int = 0
    pending_backoff: int = 0
    stuck_pending: int = 0
    failed: int = 0
    bounced: int = 0
    complained: int = 0
    suppressed: int = 0
    delivery_delayed: int = 0
    retry_exhausted: int = 0
    oldest_pending_scheduled_at: datetime | None = None
    stuck_threshold_minutes: int
    max_attempts: int
    template_window_hours: int
    template_stats: list[AdminEmailOutboxTemplateSummary] = Field(default_factory=list)


class AdminEmailDeliverabilityCheck(BaseModel):
    key: str
    label: str
    status: Literal["ok", "warn", "error", "unknown"]
    message: str | None = None


class AdminEmailDeliverabilityDomain(BaseModel):
    from_email: str
    from_domain: str | None = None
    domain_status: str | None = None
    sending_capability: str | None = None
    domain_matched: bool | None = None
    domains_checked: int = 0
    error_class: str | None = None


class AdminEmailDeliverabilityWebhook(BaseModel):
    signature_configured: bool
    unsigned_allowed: bool
    latest_processed_at: datetime | None = None
    recent_events: dict[str, int] = Field(default_factory=dict)


class AdminEmailDeliverabilitySuppression(BaseModel):
    active_suppressions: int = 0
    released_suppressions: int = 0
    users_by_email_status: dict[str, int] = Field(default_factory=dict)


class AdminEmailDeliverabilityQueue(BaseModel):
    pending: int = 0
    sent: int = 0
    delivered: int = 0
    delivery_delayed: int = 0
    bounced: int = 0
    complained: int = 0
    suppressed: int = 0
    failed: int = 0


class AdminEmailDeliverability(BaseModel):
    generated_at: datetime
    status: Literal["ok", "degraded", "unknown"]
    resend_api_configured: bool
    console_mode: bool
    domain: AdminEmailDeliverabilityDomain
    webhook: AdminEmailDeliverabilityWebhook
    suppression: AdminEmailDeliverabilitySuppression
    queue: AdminEmailDeliverabilityQueue
    checks: list[AdminEmailDeliverabilityCheck] = Field(default_factory=list)


class AdminTelegramOutboxCategorySummary(BaseModel):
    category: str
    total: int = 0
    pending: int = 0
    sent: int = 0
    skipped: int = 0
    failed: int = 0
    retry_exhausted: int = 0
    retry_exhausted_rate: float = 0.0


class AdminTelegramOutboxSummary(BaseModel):
    total: int = 0
    pending_total: int = 0
    pending_due: int = 0
    pending_backoff: int = 0
    stuck_pending: int = 0
    sent: int = 0
    skipped: int = 0
    failed: int = 0
    retry_exhausted: int = 0
    oldest_pending_scheduled_at: datetime | None = None
    stuck_threshold_minutes: int
    max_attempts: int
    category_window_hours: int
    category_stats: list[AdminTelegramOutboxCategorySummary] = Field(default_factory=list)


class AdminPiiRetentionSummary(BaseModel):
    dry_run: bool = True
    generated_at: datetime
    user_pii_cutoff: datetime
    session_cutoff: datetime
    user_pii_grace_days: int
    session_grace_days: int
    total_candidates: int = 0
    deleted_user_pii_candidates: int = 0
    deleted_user_oauth_identity_candidates: int = 0
    excluded_privileged_deleted_users: int = 0
    expired_signup_verifications: int = 0
    expired_password_reset_tokens: int = 0
    old_revoked_sessions: int = 0
    old_expired_sessions: int = 0
    expired_oauth_login_states: int = 0
    expired_mobile_oauth_exchanges: int = 0


class AdminRecordRetentionSummary(BaseModel):
    """ADR-083 — 탈퇴 회원 콘텐츠·메일 발송·동의/권리 요청 기록·위치 확인자료 아카이브의 파기 후보 수."""

    dry_run: bool = True
    generated_at: datetime
    email_cutoff: datetime
    consent_cutoff: datetime
    dsr_cutoff: datetime
    location_purge_cutoff: datetime
    email_retention_days: int
    consent_retention_months: int
    dsr_retention_months: int
    location_purge_months: int
    total_candidates: int = 0
    # 승인 판단 근거(지우지 않는 것 포함): 처리할 탈퇴 회원 수, 비활성 상속자에게 가는 여행, 휴지통에 들어갈 첨부,
    # 다른 회원 여행에 남는 탈퇴자 장소·첨부, 폐기할 공유 링크.
    withdrawn_users: int = 0
    withdrawn_users_not_yet_anonymized: int = 0
    withdrawn_trips_to_inactive_heir: int = 0
    withdrawn_trips_held: int = 0
    withdrawn_trash_attachments: int = 0
    withdrawn_shared_pois_kept: int = 0
    withdrawn_shared_attachments_kept: int = 0
    withdrawn_share_links: int = 0
    withdrawn_trips_to_transfer: int = 0
    withdrawn_trips_to_trash: int = 0
    withdrawn_memberships: int = 0
    withdrawn_comments: int = 0
    withdrawn_telegram_targets: int = 0
    withdrawn_mcp_tokens: int = 0
    expired_email_queue: int = 0
    email_token_payloads: int = 0
    expired_consent_events: int = 0
    expired_user_consents: int = 0
    expired_dsr_requests: int = 0
    expired_location_archive: int = 0


class AdminAuditRetentionSummary(BaseModel):
    dry_run: bool = True
    generated_at: datetime
    audit_cutoff: datetime
    audit_retention_days: int
    policy: Literal["append_only_cold_storage"] = "append_only_cold_storage"
    admin_audit_pii_over_retention: int = 0


class AdminLocationLogArchivePurposeSummary(BaseModel):
    purpose: str
    total: int = 0


class AdminLocationLogArchiveSummary(BaseModel):
    dry_run: bool = True
    generated_at: datetime
    archive_cutoff: datetime
    location_retention_months: int
    total_candidates: int = 0
    oldest_candidate_at: datetime | None = None
    newest_candidate_at: datetime | None = None
    archive_tail_log_id: int | None = None
    active_head_log_id: int | None = None
    active_rows_after_cutoff: int = 0
    chain_bridge_required: bool = False
    bridge_anchor_matches: bool | None = None
    pending_outbox_total: int = 0
    pending_outbox_before_cutoff: int = 0
    archive_blocked_by_pending_outbox: bool = False
    oldest_pending_outbox_at: datetime | None = None
    purpose_stats: list[AdminLocationLogArchivePurposeSummary] = Field(default_factory=list)


class AdminRetentionRun(BaseModel):
    run_id: uuid.UUID
    mode: Literal["dry_run", "execute"]
    scope: Literal["all", "pii", "location"]
    status: Literal[
        "dry_run", "approved", "revoked", "executing", "completed", "failed", "rolled_back"
    ]
    candidate_snapshot: dict[str, Any] = Field(default_factory=dict)
    result: dict[str, Any] = Field(default_factory=dict)
    kill_switch_enabled: bool = False
    access_reason: str
    # 예약 실행(ADR-083)은 관리자가 없다 — `trigger="schedule"`이면 None이고 `schedule_date`(KST)가 있다.
    actor_user_id: uuid.UUID | None = None
    trigger: Literal["admin", "schedule"] = "admin"
    schedule_date: date | None = None
    # 예약 dry-run 영수증의 관리자 승인(ADR-083). 승인 24시간 뒤부터 예약 실행이 실제로 지운다.
    approved_by_user_id: uuid.UUID | None = None
    approved_at: datetime | None = None
    # 승인 무효화(관리자 해제·스위치 내림·영수증 공백·기간/앱 변경·범위 급증·승인자 권한 상실).
    approval_revoked_at: datetime | None = None
    approval_revoked_reason: str | None = None
    approval_revoked_by_user_id: uuid.UUID | None = None
    error_message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class AdminRetentionSummary(BaseModel):
    generated_at: datetime
    execute_enabled: bool
    confirm_phrase: str
    pii_retention: AdminPiiRetentionSummary
    audit_retention: AdminAuditRetentionSummary
    location_log_archive: AdminLocationLogArchiveSummary
    record_retention: AdminRecordRetentionSummary | None = None
    auto_execute_enabled: bool = False
    # 예약 실행을 무장한 승인(가장 최근 승인 영수증의 승인 시각). 없으면 예약 실행은 dry-run만 남긴다.
    schedule_approved_at: datetime | None = None
    latest_runs: list[AdminRetentionRun] = Field(default_factory=list)


class AdminRetentionApproveRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminRetentionRevokeRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminRetentionDryRunRequest(BaseModel):
    scope: Literal["all", "pii", "location"] = "all"
    access_reason: str = Field(min_length=1, max_length=500)


class AdminRetentionExecuteRequest(BaseModel):
    scope: Literal["all", "pii", "location"] = "all"
    access_reason: str = Field(min_length=1, max_length=500)
    # `<설정 확인 문구> <dry_run_id 앞 8자리>` — 직전 dry-run을 가리켜야 실행된다(ADR-083 재리뷰).
    confirm_phrase: str = Field(min_length=1, max_length=120)
    # 24시간 안의 같은 범위 관리자 dry-run. 그 스냅샷보다 후보가 급증하면 409 `RETENTION_SCOPE_GREW`.
    dry_run_id: uuid.UUID


class AdminRetentionRunListResponse(BaseModel):
    items: list[AdminRetentionRun] = Field(default_factory=list)
    page_size: int


class AdminPinviEtlSummary(BaseModel):
    status: AdminSystemStatus
    message: str | None = None
    latency_ms: int | None = None
    checked_at: datetime | None = None
    dagster_version: str | None = None
    dagster_webserver_version: str | None = None
    dagster_graphql_version: str | None = None
    repository_count: int | None = None
    job_count: int | None = None
    asset_count: int | None = None
    schedule_count: int | None = None
    sensor_count: int | None = None
    repositories: list[AdminDagsterRepositorySummary] = Field(default_factory=list)
    recent_runs: list[AdminDagsterRunSummary] = Field(default_factory=list)
    assets: list[AdminEtlDefinitionAsset] = Field(default_factory=list)
    jobs: list[AdminEtlDefinitionJob] = Field(default_factory=list)
    schedules: list[AdminEtlDefinitionSchedule] = Field(default_factory=list)
    sensors: list[AdminEtlDefinitionSensor] = Field(default_factory=list)
    email_outbox: AdminEmailOutboxSummary | None = None
    telegram_outbox: AdminTelegramOutboxSummary | None = None
    pii_retention: AdminPiiRetentionSummary | None = None
    audit_retention: AdminAuditRetentionSummary | None = None
    location_log_archive: AdminLocationLogArchiveSummary | None = None


class AdminDagsterJobSummary(BaseModel):
    name: str
    is_job: bool = True


class AdminDagsterTickSummary(BaseModel):
    status: str
    timestamp: float | None = None


class AdminDagsterScheduleSummary(BaseModel):
    name: str
    job_name: str | None = None
    cron_schedule: str | None = None
    execution_timezone: str | None = None
    status: str | None = None
    last_tick: AdminDagsterTickSummary | None = None


class AdminDagsterSensorSummary(BaseModel):
    name: str
    status: str | None = None
    last_tick: AdminDagsterTickSummary | None = None


class AdminDagsterRepositorySummary(BaseModel):
    name: str
    location_name: str | None = None
    jobs: list[AdminDagsterJobSummary] = Field(default_factory=list)
    schedules: list[AdminDagsterScheduleSummary] = Field(default_factory=list)
    sensors: list[AdminDagsterSensorSummary] = Field(default_factory=list)
    asset_count: int = 0
    asset_groups: list[str] = Field(default_factory=list)


class AdminDagsterRunSummary(BaseModel):
    run_id: str
    status: str
    job_name: str | None = None
    start_time: float | None = None
    end_time: float | None = None
    update_time: float | None = None
    tags: dict[str, Any] = Field(default_factory=dict)


class AdminProviderLink(BaseModel):
    rel: str
    href: str
    label: str | None = None


AdminProviderLinks = dict[str, Any] | list[AdminProviderLink]
AdminOperationState = Literal["queued", "running", "done", "failed", "cancelled"]


class AdminProviderCancellationSummary(BaseModel):
    cancellation_id: str
    status: Literal["in_progress", "retryable", "completed", "failed"]
    requested_at: datetime
    requested_by: str
    reason: str | None = None
    retryable: bool
    unresolved_member_count: int = Field(ge=0)


class AdminProviderImportJobRecord(BaseModel):
    job_id: str
    kind: Literal["import_job"]
    status: AdminOperationState
    progress: int | None = Field(default=None, ge=0, le=100)
    projected_job_id: str
    projected_job_kind: str
    projected_job_status: AdminOperationState
    projected_job_progress: int = Field(ge=0, le=100)
    projected_job_load_batch_id: str | None = None
    projected_job_parent_job_id: str | None = None
    cancellation: AdminProviderCancellationSummary | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    status_url: str | None = None
    current_stage: str | None = None
    error_message: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    links: AdminProviderLinks = Field(default_factory=list)


class AdminProviderImportJobsResponse(BaseModel):
    items: list[AdminProviderImportJobRecord] = Field(default_factory=list)
    page_size: int
    next_cursor: str | None = None


class AdminProviderImportJobCancelRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)
    kor_travel_map_reason: str | None = Field(default=None, min_length=1, max_length=500)


class AdminProviderImportJobCancellationResult(BaseModel):
    requested_job_id: str
    root_kind: Literal["import_job", "update_request"]
    root_id: str
    cancellation_id: str
    status: Literal["in_progress", "retryable", "completed", "failed"]
    requested_at: datetime
    requested_by: str
    reason: str | None = None
    retryable: bool
    unresolved_member_count: int = Field(ge=0)
    warnings: list[str] = Field(default_factory=list)


class AdminProviderDatasetSummary(BaseModel):
    provider_dataset_id: int = Field(ge=1)
    provider: str
    dataset_key: str
    sync_scope: str
    operation_key: str | None = Field(
        description="Map dataset membership의 operation 축. catalog-only 행은 명시적으로 null이다."
    )
    status: str
    last_success_at: datetime | None = None
    last_failure_at: datetime | None = None
    consecutive_failures: int = 0
    eligible_after: datetime | None = None
    schedule_next_scheduled_at: datetime | None = None
    links: AdminProviderLinks = Field(default_factory=list)
    refresh_policy: dict[str, Any] | None = None


class AdminProviderSyncResponse(BaseModel):
    items: list[AdminProviderDatasetSummary] = Field(default_factory=list)
    total: int
    schedule_source_status: Literal["ok", "unavailable", "error"]
    schedule_source_errors: list[str] = Field(default_factory=list)


class AdminKorTravelMapEtlSummary(BaseModel):
    status: AdminSystemStatus
    dagster_status: str
    checked_at: datetime | None = None
    repository_count: int | None = None
    job_count: int | None = None
    asset_count: int | None = None
    schedule_count: int | None = None
    sensor_count: int | None = None
    run_counts: dict[str, int] = Field(default_factory=dict)
    dagster_errors: list[str] = Field(default_factory=list)
    operations_by_status: dict[AdminOperationState, int] = Field(default_factory=dict)
    active_operations: int | None = None
    failed_operations_24h: int | None = None
    recent_runs: list[AdminDagsterRunSummary] = Field(default_factory=list)
    features_total: int | None = None
    source_records_total: int | None = None
    provider_dataset_count: int | None = None
    provider_failure_count: int | None = None
    recent_import_jobs: list[AdminProviderImportJobRecord] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


class AdminEtlSummary(BaseModel):
    generated_at: datetime
    pinvi: AdminPinviEtlSummary
    kor_travel_map: AdminKorTravelMapEtlSummary


class AdminDedupFeatureRecord(BaseModel):
    feature_id: str
    name: str
    kind: str
    category: str
    lon: float | None = None
    lat: float | None = None
    provider: str | None = None
    dataset_key: str | None = None


class AdminDedupReviewRecord(BaseModel):
    review_id: str
    status: str
    total_score: float
    name_score: float
    spatial_score: float
    category_score: float
    distance_m: float | None = None
    feature_a: AdminDedupFeatureRecord
    feature_b: AdminDedupFeatureRecord
    decision_reason: str | None = None
    reviewed_at: datetime | None = None
    reviewed_by: str | None = None
    created_at: datetime


class AdminDedupReviewPagedResponse(BaseModel):
    items: list[AdminDedupReviewRecord] = Field(default_factory=list)
    page_size: int
    next_cursor: str | None = None


AdminDedupDecision = Literal["accepted", "rejected", "merged", "ignored"]


class AdminDedupDecisionRequest(BaseModel):
    decision: AdminDedupDecision
    access_reason: str = Field(min_length=1, max_length=500)
    kor_travel_map_reason: str | None = Field(default=None, min_length=1, max_length=500)
    master_feature_id: str | None = Field(default=None, min_length=1, max_length=200)

    @model_validator(mode="after")
    def _check_master_feature_id(self) -> AdminDedupDecisionRequest:
        if self.decision == "merged" and not self.master_feature_id:
            raise ValueError("merged decision에는 master_feature_id가 필요합니다.")
        return self


class AdminDedupDecisionResponse(BaseModel):
    review_id: str
    decision: AdminDedupDecision
    changed: bool
    master_feature_id: str | None = None
    loser_feature_id: str | None = None
    merge_id: str | None = None
    source_links_moved: int | None = None
    source_links_dropped: int | None = None


class AdminCategoryMappingItem(BaseModel):
    code: str
    label: str
    upstream_label: str | None = None
    parent_code: str | None = None
    depth: int = 0
    path: list[str] = Field(default_factory=list)
    maki_icon: str = "marker"
    upstream_maki_icon: str | None = None
    is_active: bool = True
    sort_order: int = 0
    tier1_code: str | None = None
    tier1_name: str | None = None
    tier2_code: str | None = None
    tier2_name: str | None = None
    tier3_code: str | None = None
    tier3_name: str | None = None
    tier4_code: str | None = None
    tier4_name: str | None = None
    db_active: bool | None = None
    db_feature_count: int | None = None
    display_name_ko: str | None = None
    marker_color: str | None = Field(default=None, pattern=r"^P-(0[1-9]|1[0-6])$")
    marker_icon: str | None = Field(default=None, pattern=r"^[a-z0-9_-]{1,64}$")
    effective_label: str
    effective_marker_color: str | None = Field(default=None, pattern=r"^P-(0[1-9]|1[0-6])$")
    effective_maki_icon: str = "marker"
    has_override: bool = False
    override_updated_at: datetime | None = None
    override_updated_by_user_id: uuid.UUID | None = None


class AdminCategoryMappingsResponse(BaseModel):
    source_of_truth: str = "kor-travel-map:/v1/categories"
    mode: Literal["pinvi_override"] = "pinvi_override"
    include_counts: bool = True
    active_only: bool = False
    total_count: int = 0
    filtered_count: int = 0
    active_count: int = 0
    inactive_count: int = 0
    db_feature_total: int | None = None
    override_count: int = 0
    items: list[AdminCategoryMappingItem] = Field(default_factory=list)


class AdminCategoryMappingUpdateRequest(BaseModel):
    display_name_ko: str | None = Field(default=None, min_length=1, max_length=120)
    marker_color: str | None = Field(default=None, pattern=r"^P-(0[1-9]|1[0-6])$")
    marker_icon: str | None = Field(default=None, pattern=r"^[a-z0-9_-]{1,64}$")
    access_reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def _check_override_fields(self) -> AdminCategoryMappingUpdateRequest:
        if {"display_name_ko", "marker_color", "marker_icon"}.isdisjoint(self.model_fields_set):
            raise ValueError("변경할 category mapping override 필드가 필요합니다.")
        return self


class AdminCategoryMappingRollbackRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminSeedScenario(BaseModel):
    key: str
    title: str
    description: str
    destructive: bool = False
    confirm_phrase: str
    steps: list[str] = Field(default_factory=list)


class AdminSeedScenarioListResponse(BaseModel):
    environment: str
    enabled: bool
    mode: Literal["dry_run_only"] = "dry_run_only"
    scenarios: list[AdminSeedScenario] = Field(default_factory=list)


class AdminSeedScenarioRunRequest(BaseModel):
    confirm: str = Field(min_length=1, max_length=120)
    access_reason: str = Field(min_length=1, max_length=500)
    dry_run: bool = True


class AdminResetStatusResponse(BaseModel):
    environment: str
    enabled: bool
    mode: Literal["dry_run_only"] = "dry_run_only"
    confirm_phrase: str = "RESET"
    target_schemas: list[str] = Field(default_factory=lambda: ["app"])


class AdminResetRunRequest(BaseModel):
    confirm: str = Field(min_length=1, max_length=120)
    access_reason: str = Field(min_length=1, max_length=500)
    dry_run: bool = True
    include_seed: bool = False


class AdminDevSafetyActionResult(BaseModel):
    action: str
    target: str
    status: Literal["dry_run"]
    dry_run: bool = True
    audit_log_id: int
    would_execute: list[str] = Field(default_factory=list)
    message: str


AdminSecurityIncidentStatus = Literal[
    "detected",
    "triage",
    "notification_decision",
    "reported",
    "closed",
]
AdminSecurityIncidentSeverity = Literal["low", "medium", "high", "critical"]


class AdminSecurityIncidentRecord(BaseModel):
    incident_id: uuid.UUID
    incident_type: str
    severity: AdminSecurityIncidentSeverity
    status: AdminSecurityIncidentStatus
    source: str | None = None
    summary: str
    details: dict[str, Any] = Field(default_factory=dict)
    affected_user_count: int = 0
    notification_required: bool = False
    assigned_cpo_user_id: uuid.UUID | None = None
    request_id: uuid.UUID | None = None
    detected_at: datetime
    cpo_review_due_at: datetime
    external_report_due_at: datetime
    cpo_notified_at: datetime | None = None
    acknowledged_at: datetime | None = None
    notification_decision_at: datetime | None = None
    notified_at: datetime | None = None
    kisa_reported_at: datetime | None = None
    resolved_at: datetime | None = None
    notification_payload_hash: str | None = None
    external_report_receipt_ref: str | None = None
    evidence_attachment_id: uuid.UUID | None = None
    cpo_review_overdue: bool = False
    external_report_overdue: bool = False
    next_action: str
    created_at: datetime
    updated_at: datetime


class AdminSecurityIncidentListResponse(BaseModel):
    items: list[AdminSecurityIncidentRecord] = Field(default_factory=list)
    page_size: int
    total: int


class AdminSecurityIncidentCreateRequest(BaseModel):
    incident_type: str = Field(min_length=1, max_length=64)
    severity: AdminSecurityIncidentSeverity
    source: str | None = Field(default=None, max_length=64)
    summary: str = Field(min_length=1, max_length=240)
    details: dict[str, Any] = Field(default_factory=dict)
    affected_user_count: int = Field(default=0, ge=0)
    detected_at: datetime | None = None
    access_reason: str = Field(min_length=1, max_length=500)
    evidence_attachment_id: uuid.UUID | None = None


class AdminSecurityIncidentTriageRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)
    evidence_attachment_id: uuid.UUID | None = None


class AdminSecurityIncidentDecisionRequest(BaseModel):
    notification_required: bool
    decision_reason: str = Field(min_length=1, max_length=1000)
    access_reason: str = Field(min_length=1, max_length=500)
    evidence_attachment_id: uuid.UUID | None = None


class AdminSecurityIncidentNotifyRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    access_reason: str = Field(min_length=1, max_length=500)
    subject: str = Field(default="Pinvi 개인정보 보호 알림", min_length=1, max_length=255)
    recipient_email: str | None = Field(default=None, max_length=320)


class AdminSecurityIncidentReportRequest(BaseModel):
    receipt_ref: str = Field(min_length=1, max_length=160)
    access_reason: str = Field(min_length=1, max_length=500)
    evidence_attachment_id: uuid.UUID | None = None


class AdminSecurityIncidentCloseRequest(BaseModel):
    closure_note: str = Field(min_length=1, max_length=1000)
    access_reason: str = Field(min_length=1, max_length=500)
    evidence_attachment_id: uuid.UUID | None = None


AdminRateLimitIdentityKind = Literal["ip", "ip_email", "user", "shared_token"]
AdminRateLimitOverrideAction = Literal["blocked", "allowed"]
AdminRateLimitBucketStatus = Literal["observed", "blocked", "allowed", "expired"]
AdminRateLimitOverrideStatus = Literal["blocked", "allowed", "expired", "revoked"]


class AdminRateLimitPolicyRecord(BaseModel):
    name: str
    limit_per_minute: int
    identity_kind: AdminRateLimitIdentityKind


class AdminRateLimitBackendStatus(BaseModel):
    enabled: bool
    configured_backend: str
    effective_backend: str
    window_seconds: int
    fail_open: bool
    fail_closed: bool
    store_status: Literal["ok", "degraded", "not_applicable"]
    store_error_class: str | None = None
    store_error_message: str | None = None


class AdminRateLimitOverrideRecord(BaseModel):
    override_id: uuid.UUID
    limit_name: str
    bucket_hash_prefix: str
    identity_kind: AdminRateLimitIdentityKind
    identity_label: str
    action: AdminRateLimitOverrideAction
    status: AdminRateLimitOverrideStatus
    reason: str
    created_by_user_id: uuid.UUID
    expires_at: datetime
    revoked_at: datetime | None = None
    revoked_by_user_id: uuid.UUID | None = None
    revoked_reason: str | None = None
    created_at: datetime
    updated_at: datetime


class AdminRateLimitBucketRecord(BaseModel):
    bucket_hash_prefix: str
    limit_name: str
    identity_kind: AdminRateLimitIdentityKind
    count: int
    limit: int
    remaining: int
    rate_limited: bool
    window_start: datetime
    expires_at: datetime
    updated_at: datetime
    status: AdminRateLimitBucketStatus
    active_override_id: uuid.UUID | None = None
    active_override_action: AdminRateLimitOverrideAction | None = None


class AdminRateLimitSuspiciousActivityRecord(BaseModel):
    signal: Literal["auth_low_repeated_attempt", "shared_token_pressure", "storage_upload_pressure"]
    bucket: AdminRateLimitBucketRecord


class AdminRateLimitAbuseSummary(BaseModel):
    generated_at: datetime
    backend: AdminRateLimitBackendStatus
    policies: list[AdminRateLimitPolicyRecord] = Field(default_factory=list)
    buckets: list[AdminRateLimitBucketRecord] = Field(default_factory=list)
    overrides: list[AdminRateLimitOverrideRecord] = Field(default_factory=list)
    suspicious: list[AdminRateLimitSuspiciousActivityRecord] = Field(default_factory=list)
    rate_limited_bucket_count: int = 0
    active_override_count: int = 0
    suspicious_count: int = 0


class AdminRateLimitOverrideCreateRequest(BaseModel):
    limit_name: str = Field(min_length=1, max_length=80)
    identity_kind: AdminRateLimitIdentityKind
    ip: str | None = Field(default=None, min_length=1, max_length=64)
    email: str | None = Field(default=None, min_length=3, max_length=320)
    user_id: uuid.UUID | None = None
    shared_token: str | None = Field(default=None, min_length=8, max_length=512)
    action: AdminRateLimitOverrideAction
    ttl_minutes: int = Field(ge=1, le=43_200)
    access_reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def _check_identity_fields(self) -> AdminRateLimitOverrideCreateRequest:
        if self.identity_kind == "ip" and not self.ip:
            raise ValueError("ip identity에는 ip가 필요합니다.")
        if self.identity_kind == "ip_email" and (not self.ip or not self.email):
            raise ValueError("ip_email identity에는 ip와 email이 필요합니다.")
        if self.identity_kind == "user" and self.user_id is None:
            raise ValueError("user identity에는 user_id가 필요합니다.")
        if self.identity_kind == "shared_token" and not self.shared_token:
            raise ValueError("shared_token identity에는 shared_token이 필요합니다.")
        return self


class AdminRateLimitOverrideRollbackRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)
    rollback_reason: str | None = Field(default=None, min_length=1, max_length=500)


class AdminIntegrityIssueRecord(BaseModel):
    issue_id: str
    source: Literal["kor_travel_map", "pinvi_app"] = "kor_travel_map"
    violation_type: str
    severity: str
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)
    status: str
    detected_at: datetime
    provider: str | None = None
    dataset_key: str | None = None
    feature_id: str | None = None
    source_record_key: str | None = None
    resolved_at: datetime | None = None


class AdminIntegrityIssuesResponse(BaseModel):
    items: list[AdminIntegrityIssueRecord] = Field(default_factory=list)
    page_size: int
    next_cursor: str | None = None


AdminIntegrityIssueAction = Literal["resolve", "ignore", "reopen"]


class AdminIntegrityIssueActionRequest(BaseModel):
    action: AdminIntegrityIssueAction
    access_reason: str = Field(min_length=1, max_length=500)
    kor_travel_map_reason: str | None = Field(default=None, max_length=500)


class AdminIntegrityIssueActionResponse(BaseModel):
    action: AdminIntegrityIssueAction
    issue: AdminIntegrityIssueRecord


class AdminConsistencyReportRecord(BaseModel):
    report_id: str
    batch_id: str
    started_at: datetime
    finished_at: datetime | None = None
    severity_max: str
    cases: list[dict[str, Any]] = Field(default_factory=list)
    summary: dict[str, Any] = Field(default_factory=dict)


class AdminConsistencyReportsResponse(BaseModel):
    items: list[AdminConsistencyReportRecord] = Field(default_factory=list)
    page_size: int
    next_cursor: str | None = None


class AdminUpstreamSystemLogRecord(BaseModel):
    log_id: str
    level: str
    source: str
    event: str
    message: str
    detail: dict[str, Any] = Field(default_factory=dict)
    request_id: str | None = None
    created_at: datetime


class AdminUpstreamSystemLogsResponse(BaseModel):
    items: list[AdminUpstreamSystemLogRecord] = Field(default_factory=list)
    page_size: int
    next_cursor: str | None = None


class AdminUpstreamApiCallLogRecord(BaseModel):
    log_id: str
    method: str
    path: str
    status_code: int
    duration_ms: int
    request_id: str | None = None
    error_code: str | None = None
    created_at: datetime


class AdminUpstreamApiCallLogsResponse(BaseModel):
    items: list[AdminUpstreamApiCallLogRecord] = Field(default_factory=list)
    page_size: int
    next_cursor: str | None = None


class AdminDebugLogStreamStatus(BaseModel):
    mode: Literal["polling"]
    status: Literal["ok"]
    poll_interval_ms: int
    sources: list[str] = Field(default_factory=list)
    loki_enabled: bool = False
    sse_enabled: bool = False
    message: str


AdminRequestTimelineStatus = Literal["ok", "partial"]


class AdminRequestTimelineSource(BaseModel):
    source: str
    status: Literal["ok", "degraded"]
    event_count: int = 0
    message: str | None = None


class AdminRequestTimelineEvent(BaseModel):
    event_id: str
    occurred_at: datetime
    source: str
    title: str
    status: str | None = None
    duration_ms: int | None = None
    error_code: str | None = None
    detail: dict[str, Any] = Field(default_factory=dict)


class AdminRequestTimelineResponse(BaseModel):
    request_id: uuid.UUID
    generated_at: datetime
    status: AdminRequestTimelineStatus
    started_at: datetime | None = None
    finished_at: datetime | None = None
    duration_ms: int | None = None
    sources: list[AdminRequestTimelineSource] = Field(default_factory=list)
    events: list[AdminRequestTimelineEvent] = Field(default_factory=list)


# kor-travel-map 3축 feature state (Map `1f2bdc3a` "complete feature state cutover").
# 합성 단일 문자열 `status`는 Map admin/user 표면에서 모두 사라졌다. 세 축은 서로
# 독립적으로 움직이므로(예: lifecycle=active + publication=suppressed + quality=quarantined)
# Pinvi도 파생 문자열로 뭉개지 않고 축 그대로 들고 다닌다.
AdminFeatureLifecycleState = Literal["active", "retired"]
AdminFeaturePublicationState = Literal["draft", "published", "suppressed"]
AdminFeatureQualityState = Literal["valid", "quarantined"]

# Map `GET /v1/admin/features`의 `sort` enum과 동일해야 한다 — 3축 cutover에서
# `status` 정렬 키가 사라졌고, 모르는 값을 보내면 Map이 422로 거절한다.
AdminFeatureSort = Literal[
    "name",
    "updated_at",
    "created_at",
    "kind",
    "provider",
    "issue_count",
]
AdminFeatureSortOrder = Literal["asc", "desc"]


class AdminFeatureIssueSummary(BaseModel):
    issue_id: str | None = None
    violation_type: str | None = None
    severity: str | None = None
    message: str | None = None
    detected_at: datetime | None = None


class AdminFeatureSummary(BaseModel):
    feature_id: str
    kind: str
    name: str
    category: str
    # Map `AdminFeatureRecord`는 세 축을 non-null 필수로 준다(기본값 없음).
    lifecycle_state: AdminFeatureLifecycleState
    publication_state: AdminFeaturePublicationState
    quality_state: AdminFeatureQualityState
    lon: float | None = None
    lat: float | None = None
    address_label: str | None = None
    primary_provider: str | None = None
    primary_dataset_key: str | None = None
    issue_count: int = 0
    issues: list[AdminFeatureIssueSummary] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class AdminFeaturePagedResponse(BaseModel):
    items: list[AdminFeatureSummary]
    page_size: int
    next_cursor: str | None = None
    duration_ms: int | None = None


class AdminFeatureDetailFeature(BaseModel):
    feature_id: str
    kind: str
    name: str
    category: str
    # Map `AdminFeatureDetailFeatureRecord`도 목록과 같은 3축을 non-null 필수로 준다.
    lifecycle_state: AdminFeatureLifecycleState
    publication_state: AdminFeaturePublicationState
    quality_state: AdminFeatureQualityState
    lon: float | None = None
    lat: float | None = None
    coord_precision_digits: int | None = None
    area_square_meters: float | None = None
    address: dict[str, Any] = Field(default_factory=dict)
    detail: dict[str, Any] = Field(default_factory=dict)
    urls: dict[str, Any] = Field(default_factory=dict)
    raw_refs: list[dict[str, Any]] = Field(default_factory=list)
    legal_dong_code: str | None = None
    road_name_code: str | None = None
    road_address_management_no: str | None = None
    admin_dong_code: str | None = None
    sido_code: str | None = None
    sigungu_code: str | None = None
    marker_icon: str | None = None
    marker_color: str | None = None
    parent_feature_id: str | None = None
    sibling_group_id: str | None = None
    data_origin: str | None = None
    data_version: int | None = None
    user_change_kind: str | None = None
    user_change_status: str | None = None
    user_change_request_id: str | None = None
    user_deleted_at: datetime | None = None
    user_deleted_by: str | None = None
    user_change_reason: str | None = None
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None = None


class AdminFeatureDetailSource(BaseModel):
    source_record_key: str
    provider: str
    dataset_key: str
    source_entity_type: str
    source_entity_id: str
    source_version: str | None = None
    source_role: str
    match_method: str
    confidence: int
    # Map `AdminFeatureDetailSourceRecord`에는 이 필드가 없다(primary 여부는
    # `source_role`이 표현한다). 필수로 두면 상세 proxy가 통째로 502가 되므로
    # optional로 두고, 값이 오면 그대로 통과시킨다.
    is_primary_source: bool | None = None
    raw_name: str | None = None
    raw_address: str | None = None
    raw_longitude: float | None = None
    raw_latitude: float | None = None
    raw_payload_hash: str | None = None
    raw_data: dict[str, Any] = Field(default_factory=dict)
    fetched_at: datetime
    imported_at: datetime
    expires_at: datetime | None = None
    linked_at: datetime


class AdminFeatureDetailIssue(BaseModel):
    issue_id: str
    provider: str | None = None
    dataset_key: str | None = None
    source_record_key: str | None = None
    violation_type: str
    severity: str
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)
    status: str
    detected_at: datetime
    resolved_at: datetime | None = None


class AdminFeatureDetailOverride(BaseModel):
    override_id: str
    source_record_key: str | None = None
    field_path: str
    source_value: Any = None
    override_value: Any = None
    prevent_provider_reactivation: bool
    status: str
    reason: str | None = None
    created_by: str | None = None
    created_at: datetime


class AdminFeatureDetailVersion(BaseModel):
    feature_id: str
    version: int
    origin: str
    change_kind: str
    payload: dict[str, Any] = Field(default_factory=dict)
    request_id: str | None = None
    created_by: str | None = None
    created_at: datetime


class AdminFeatureDetailFile(BaseModel):
    file_id: str
    file_type: str
    storage_backend: str
    bucket: str
    object_key: str
    source_url: str | None = None
    public_url: str | None = None
    content_type: str | None = None
    byte_size: int | None = None
    checksum_sha256: str | None = None
    width: int | None = None
    height: int | None = None
    role: str
    display_order: int
    alt_text: str | None = None
    provider: str | None = None
    dataset_key: str | None = None
    source_record_key: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class AdminFeatureDetailStateTransition(BaseModel):
    transition_id: int
    from_lifecycle_state: AdminFeatureLifecycleState | None = None
    from_publication_state: AdminFeaturePublicationState | None = None
    from_quality_state: AdminFeatureQualityState | None = None
    to_lifecycle_state: AdminFeatureLifecycleState
    to_publication_state: AdminFeaturePublicationState
    to_quality_state: AdminFeatureQualityState
    transition_kind: str
    reason_code: str
    principal: str
    provider_dataset_id: int | None = None
    source_entity_key: str | None = None
    source_record_key: str | None = None
    causation_ref: str | None = None
    occurred_at: datetime
    row_revision: int = Field(ge=1)


class AdminFeatureDetailCuration(BaseModel):
    """Map curation view에서 Admin 상세 표시가 소비하는 안정 subset."""

    curation_item_id: uuid.UUID
    collection_id: uuid.UUID
    collection_key: str
    title: str
    edition_key: str
    theme_slug: str
    theme_name: str
    theme_group: str
    feature_id: str | None
    feature_name: str | None
    feature_kind: str | None
    feature_category: str | None
    place_name: str
    address_hint: str | None
    status: Literal["candidate", "included", "rejected", "archived"]
    sort_order: int
    item_title: str | None
    item_summary: str | None
    curation_relation: Literal[
        "primary_stop",
        "food_stop",
        "cafe_stop",
        "bookstore_stop",
        "nearby_option",
        "accessibility_support",
        "pet_support",
        "family_support",
        "theme_area_anchor",
    ]
    reuse_policy: Literal["allowed", "blocked", "manual_review"]
    row_revision: str = Field(pattern=r"^[1-9][0-9]*$")
    updated_at: datetime


class AdminFeatureDetail(BaseModel):
    feature: AdminFeatureDetailFeature
    sources: list[AdminFeatureDetailSource] = Field(default_factory=list)
    issues: list[AdminFeatureDetailIssue] = Field(default_factory=list)
    overrides: list[AdminFeatureDetailOverride] = Field(default_factory=list)
    state_transitions: list[AdminFeatureDetailStateTransition] = Field(default_factory=list)
    versions: list[AdminFeatureDetailVersion] = Field(default_factory=list)
    files: list[AdminFeatureDetailFile] = Field(default_factory=list)
    curations: list[AdminFeatureDetailCuration] = Field(default_factory=list)


class AdminFeatureSourcesResponse(BaseModel):
    feature_id: str
    items: list[AdminFeatureDetailSource] = Field(default_factory=list)


class AdminFeatureOverridesResponse(BaseModel):
    feature_id: str
    items: list[AdminFeatureDetailOverride] = Field(default_factory=list)


class AdminFeatureWeatherMetric(WeatherMetric):
    """공개 metric에 실제 원천 provenance를 보존한다.

    원천 정수 dataset registry가 없으면 ID·표시명은 null이다.
    dataset_key도 직접 weather의 실제 값을 보존하고 Map 상태에 없으면 null이다.
    """

    provider_dataset_id: int | None = None
    dataset_key: str | None
    dataset_display_name: str | None = None
    known_at: datetime | None = None


class AdminFeatureWeatherValuesResponse(BaseModel):
    feature_id: str
    asof: datetime | None = None
    latest_at: datetime | None = None
    is_stale: bool = False
    source_styles: list[str] = Field(default_factory=list)
    items: list[AdminFeatureWeatherMetric] = Field(default_factory=list)


class AdminUserFileQuota(BaseModel):
    attachment_max_upload_bytes_override: int | None = Field(default=None, gt=0)
    trip_attachment_quota_bytes_override: int | None = Field(default=None, gt=0)
    user_attachment_quota_bytes_override: int | None = Field(default=None, gt=0)
    effective_attachment_max_upload_bytes: int = Field(default=10 * 1024 * 1024, gt=0)
    effective_trip_attachment_quota_bytes: int = Field(default=100 * 1024 * 1024, gt=0)
    effective_user_attachment_quota_bytes: int = Field(default=1024 * 1024 * 1024, gt=0)


class AdminUserDetail(AdminUserSummary):
    email: str
    email_revealed: bool
    email_status: Literal["active", "bounced", "complained", "suppressed"]
    is_active: bool
    avatar_url: str | None = None
    avatar_kind: Literal["default", "upload", "external"] = "default"
    avatar_content_type: str | None = None
    avatar_byte_size: int | None = None
    avatar_updated_at: datetime | None = None
    has_avatar: bool = False
    file_quota: AdminUserFileQuota = Field(default_factory=AdminUserFileQuota)
    recent_audit: list[AdminAuditEntry] = Field(default_factory=list)


class AdminUserRoleMutationRequest(BaseModel):
    role: Literal["admin", "operator", "cpo"]
    access_reason: str = Field(min_length=1, max_length=500)


class AdminUserLifecycleRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminUserLifecycleConfirmRequest(AdminUserLifecycleRequest):
    confirm: str = Field(min_length=1, max_length=64)


class AdminUserSessionRecord(BaseModel):
    session_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None
    user_agent: str | None = None
    ip_hash: str | None = None
    is_active: bool
    # "로그인 유지" 계열인지와 그 계열의 절대 만료(로그인 + 365일, 0110).
    remember_me: bool = False
    absolute_expires_at: datetime | None = None


class AdminUserSessionsResponse(BaseModel):
    user_id: uuid.UUID
    items: list[AdminUserSessionRecord] = Field(default_factory=list)


class AdminPermissionMatrixEntry(BaseModel):
    resource: str
    action: str
    route: str
    roles: list[Literal["user", "admin", "operator", "cpo"]]
    access_reason_required: bool = False
    audit_required: bool = False
    notes: str | None = None


class AdminPermissionMatrixResponse(BaseModel):
    roles: dict[Literal["user", "admin", "operator", "cpo"], str]
    entries: list[AdminPermissionMatrixEntry] = Field(default_factory=list)


class AdminActionRequest(BaseModel):
    """force-verify / disable 등 위험 액션 — 사유 필수."""

    access_reason: str = Field(min_length=1, max_length=500)


class AdminAvatarApplyRequest(AvatarApplyRequest):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminAvatarDeleteRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminAvatarSettings(BaseModel):
    avatar_max_upload_bytes: int = Field(gt=0)


class AdminAvatarSettingsUpdateRequest(BaseModel):
    avatar_max_upload_bytes: int = Field(gt=0, le=104_857_600)
    access_reason: str = Field(min_length=1, max_length=500)


class AdminFileStorageSettings(BaseModel):
    attachment_max_upload_bytes: int = Field(gt=0)
    trip_attachment_quota_bytes: int = Field(gt=0)
    user_attachment_quota_bytes: int = Field(gt=0)


class AdminFileStorageSettingsUpdateRequest(BaseModel):
    attachment_max_upload_bytes: int = Field(gt=0, le=1_073_741_824)
    trip_attachment_quota_bytes: int = Field(gt=0, le=10_737_418_240)
    user_attachment_quota_bytes: int = Field(gt=0, le=109_951_162_777_600)
    access_reason: str = Field(min_length=1, max_length=500)


class AdminUserFileQuotaUpdateRequest(BaseModel):
    attachment_max_upload_bytes_override: int | None = Field(default=None, gt=0)
    trip_attachment_quota_bytes_override: int | None = Field(default=None, gt=0)
    user_attachment_quota_bytes_override: int | None = Field(default=None, gt=0)
    access_reason: str = Field(min_length=1, max_length=500)


class AdminPagedResponse(BaseModel):
    items: list[AdminUserSummary]
    total: int
    page: int
    limit: int


TripStatus = Literal["draft", "planned", "in_progress", "completed", "archived"]
TripVisibility = Literal["private", "unlisted", "public"]
TripCompanionRole = Literal["co_owner", "editor", "viewer"]
TripShareLinkVisibility = Literal["view_only", "comment", "edit"]
AdminOperationTarget = Literal["trip", "day", "poi"]
AdminOperationAction = Literal["copy", "move", "delete"]
AdminMoveDeletePolicy = Literal["move", "delete", "keep", "orphan"]


class AdminTripSummary(BaseModel):
    trip_id: uuid.UUID
    owner_user_id: uuid.UUID
    owner_email_masked: str
    title: str
    region_hint: str | None
    primary_region_code: str | None
    primary_region_source: Literal["manual", "poi_snapshot", "geocoded"] | None
    start_date: date | None
    end_date: date | None
    visibility: TripVisibility
    status: TripStatus
    version: int
    day_count: int
    poi_count: int
    companion_count: int
    share_link_count: int
    created_at: datetime
    updated_at: datetime


class AdminTripCompanionSummary(BaseModel):
    companion_id: uuid.UUID
    user_id: uuid.UUID | None
    invited_email_masked: str | None
    invited_nickname: str | None
    role: TripCompanionRole
    invited_at: datetime
    joined_at: datetime | None


class AdminTripShareLinkSummary(BaseModel):
    share_id: uuid.UUID
    visibility: TripShareLinkVisibility
    expires_at: datetime | None
    revoked_at: datetime | None
    last_used_at: datetime | None
    created_at: datetime


class AdminTripDaySummary(BaseModel):
    day_index: int
    date: date | None
    title: str | None
    note: str | None
    poi_count: int
    created_at: datetime
    updated_at: datetime


class AdminTripPoiSummary(BaseModel):
    attachment_id: uuid.UUID
    day_index: int
    day_date: date | None
    day_title: str | None
    sort_order: str
    feature_id: str | None
    feature_label: str | None
    feature_snapshot: dict[str, Any]
    lon: float | None = None
    lat: float | None = None
    address_label: str | None = None
    added_by_user_id: uuid.UUID
    added_by_email_masked: str | None
    feature_link_broken_at: datetime | None
    custom_marker_color: str | None
    custom_marker_icon: str | None
    planned_arrival_at: datetime | None
    planned_departure_at: datetime | None
    user_note: str | None
    budget_amount: Decimal | None
    actual_amount: Decimal | None
    currency: str
    user_url: str | None
    version: int
    created_at: datetime
    updated_at: datetime


class AdminTripDetail(AdminTripSummary):
    description: str | None
    companions: list[AdminTripCompanionSummary] = Field(default_factory=list)
    days: list[AdminTripDaySummary] = Field(default_factory=list)
    pois: list[AdminTripPoiSummary] = Field(default_factory=list)
    attachments: list[AttachmentLibraryItem] = Field(default_factory=list)
    share_links: list[AdminTripShareLinkSummary] = Field(default_factory=list)
    recent_audit: list[AdminAuditEntry] = Field(default_factory=list)


class AdminTripCreateRequest(BaseModel):
    owner_user_id: uuid.UUID
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    region_hint: str | None = Field(default=None, max_length=120)
    primary_region_code: str | None = Field(
        default=None,
        min_length=2,
        max_length=10,
        pattern=r"^[0-9]{2,10}$",
    )
    start_date: date | None = None
    end_date: date | None = None
    visibility: TripVisibility = "private"
    status: TripStatus = "draft"
    access_reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def _check_date_range(self) -> AdminTripCreateRequest:
        if self.start_date is None and self.end_date is None:
            return self
        if self.start_date is None or self.end_date is None:
            raise ValueError("start_date와 end_date는 동시에 채워지거나 동시에 비어야 합니다.")
        if self.end_date < self.start_date:
            raise ValueError("end_date는 start_date 이후여야 합니다.")
        if (self.end_date - self.start_date).days + 1 > MAX_TRIP_DAYS:
            raise ValueError(MAX_TRIP_DAYS_MESSAGE)
        return self


class AdminTripPagedResponse(BaseModel):
    items: list[AdminTripSummary]
    total: int
    page: int
    limit: int


class AdminTripStatusRequest(BaseModel):
    status: TripStatus
    access_reason: str = Field(min_length=1, max_length=500)


class AdminOperationPolicyOption(BaseModel):
    value: AdminMoveDeletePolicy
    label: str
    allowed: bool
    reason: str | None = None


class AdminOperationImpact(BaseModel):
    target_type: AdminOperationTarget
    target_id: uuid.UUID | None = None
    trip_id: uuid.UUID
    day_index: int | None = None
    counts: dict[str, int] = Field(default_factory=dict)
    policy_options: dict[str, list[AdminOperationPolicyOption]] = Field(default_factory=dict)
    warnings: list[str] = Field(default_factory=list)


class AdminOperationResult(BaseModel):
    target_type: AdminOperationTarget
    action: AdminOperationAction
    source_trip_id: uuid.UUID
    target_trip_id: uuid.UUID | None = None
    target_id: uuid.UUID | None = None
    day_index: int | None = None
    affected: dict[str, int] = Field(default_factory=dict)


class AdminTripCopyRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    owner_user_id: uuid.UUID | None = None
    scope: Literal["all", "day", "range"] = "all"
    day_index: int | None = Field(default=None, ge=1)
    start_day_index: int | None = Field(default=None, ge=1)
    end_day_index: int | None = Field(default=None, ge=1)
    date_shift_days: int = Field(default=0, ge=-3650, le=3650)
    target_trip_id: uuid.UUID | None = None
    access_reason: str = Field(min_length=1, max_length=500)


class AdminTripMoveRequest(BaseModel):
    owner_user_id: uuid.UUID
    access_reason: str = Field(min_length=1, max_length=500)


class AdminTripDeleteRequest(BaseModel):
    child_policy: Literal["keep", "delete"] = "keep"
    access_reason: str = Field(min_length=1, max_length=500)


class AdminDayCopyRequest(BaseModel):
    target_trip_id: uuid.UUID
    target_day_index: int = Field(ge=1)
    include_pois: bool = True
    include_attachments: bool = True
    access_reason: str = Field(min_length=1, max_length=500)


class AdminDayMoveRequest(BaseModel):
    target_trip_id: uuid.UUID
    target_day_index: int = Field(ge=1)
    poi_policy: Literal["move", "delete"] = "move"
    attachment_policy: Literal["move", "delete"] = "move"
    comment_policy: Literal["move", "delete"] = "move"
    access_reason: str = Field(min_length=1, max_length=500)


class AdminDayDeleteRequest(BaseModel):
    poi_policy: Literal["delete"] = "delete"
    attachment_policy: Literal["delete"] = "delete"
    comment_policy: Literal["delete"] = "delete"
    access_reason: str = Field(min_length=1, max_length=500)


class AdminPoiCopyRequest(BaseModel):
    target_trip_id: uuid.UUID
    target_day_index: int = Field(ge=1)
    include_attachments: bool = True
    access_reason: str = Field(min_length=1, max_length=500)


class AdminPoiMoveRequest(BaseModel):
    target_trip_id: uuid.UUID
    target_day_index: int = Field(ge=1)
    attachment_policy: Literal["move", "delete"] = "move"
    comment_policy: Literal["move", "delete"] = "move"
    access_reason: str = Field(min_length=1, max_length=500)


class AdminPoiDeleteRequest(BaseModel):
    attachment_policy: Literal["delete"] = "delete"
    comment_policy: Literal["delete"] = "delete"
    access_reason: str = Field(min_length=1, max_length=500)


class AdminPoiSummary(BaseModel):
    attachment_id: uuid.UUID
    trip_id: uuid.UUID
    trip_title: str
    owner_user_id: uuid.UUID
    owner_email_masked: str
    day_index: int
    sort_order: str
    feature_id: str | None
    feature_label: str | None
    feature_link_broken_at: datetime | None
    version: int
    created_at: datetime
    updated_at: datetime


class AdminPoiDetail(AdminPoiSummary):
    added_by_user_id: uuid.UUID
    added_by_email_masked: str | None
    feature_snapshot: dict[str, Any]
    custom_marker_color: str | None
    custom_marker_icon: str | None
    planned_arrival_at: datetime | None
    planned_departure_at: datetime | None
    user_note: str | None
    budget_amount: Decimal | None
    actual_amount: Decimal | None
    currency: str
    user_url: str | None
    recent_audit: list[AdminAuditEntry] = Field(default_factory=list)


class AdminPoiCreateRequest(BaseModel):
    trip_id: uuid.UUID
    day_index: int = Field(ge=1)
    sort_order: str = Field(min_length=1, max_length=80)
    feature_id: str | None = Field(default=None, min_length=1, max_length=200)
    feature_snapshot: dict[str, Any] = Field(default_factory=dict)
    custom_marker_color: str | None = Field(default=None, pattern=r"^P-\d{2}$")
    custom_marker_icon: str | None = Field(default=None, max_length=64)
    planned_arrival_at: datetime | None = None
    planned_departure_at: datetime | None = None
    user_note: str | None = None
    budget_amount: Decimal | None = Field(default=None, ge=0)
    actual_amount: Decimal | None = Field(default=None, ge=0)
    currency: str = Field(default="KRW", min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")
    user_url: str | None = Field(default=None, max_length=2000)
    access_reason: str = Field(min_length=1, max_length=500)


class AdminPoiPagedResponse(BaseModel):
    items: list[AdminPoiSummary]
    total: int
    page: int
    limit: int


class AdminPoiLinkStatusRequest(BaseModel):
    broken: bool
    access_reason: str = Field(min_length=1, max_length=500)


class AdminBackupSnapshotRequest(BaseModel):
    access_reason: str = Field(min_length=1, max_length=500)


class AdminBackupSnapshot(BaseModel):
    snapshot_id: str
    filename: str
    path: str
    size_bytes: int
    checksum_sha256: str | None
    status: Literal["available", "verified"]
    created_at: datetime


class AdminBackupRecord(BaseModel):
    """common `kortravelcommon.db_backup.BackupRecord.to_json()` 형식(UI `BackupHistoryTable`)."""

    role: str
    backup_id: str
    state: Literal["available", "verified", "unreadable"]
    reason: str | None
    pinned: bool
    created_at: str | None
    database: str | None
    size_bytes: int | None
    sha256: str | None
    schema_revision: str | None
    server_version: str | None
    source_instance: str | None
    retention: Literal["default", "scheduled", "pinned"] | None
    labels: dict[str, str]


class AdminBackupRestoreFinding(BaseModel):
    code: str
    blocking: bool
    message: str


class AdminBackupRestorePlan(BaseModel):
    """common UI `RestorePlan` 형식. 서버가 실행 요청에서 같은 값을 다시 계산한다."""

    run_id: str
    backup_id: str
    database: str
    staging: str
    previous: str
    confirm_phrase: str
    plan_digest: str
    findings: list[AdminBackupRestoreFinding]
    steps: list[Literal["preflight", "restoring", "validating", "draining", "switching"]]
    notes: list[str]
    can_run: bool
    current_oid: int | None
    dump_sha256: str | None


class AdminBackupRestoreRequest(BaseModel):
    snapshot_id: str = Field(min_length=1, max_length=200)
    access_reason: str = Field(min_length=5, max_length=500)
    confirm_schema_swap: bool
    # 복원 계획(`GET /admin/backup/restore-hotswap/plan`)의 run id·token과 정확 확인 문구.
    run_id: str = Field(min_length=1, max_length=64)
    plan_digest: str = Field(min_length=64, max_length=64)
    confirm: str = Field(min_length=1, max_length=300)


class AdminBackupRestorePhase(BaseModel):
    name: Literal["preparing", "restoring", "validating", "draining", "switching"]
    status: Literal["pending", "running", "success", "failed", "skipped"]
    message: str | None


class AdminBackupRestoreRun(BaseModel):
    restore_id: str
    snapshot_id: str
    snapshot_path: str
    restore_schema: str
    previous_schema: str
    status: Literal["succeeded", "failed"]
    phases: list[AdminBackupRestorePhase]
    started_at: datetime
    completed_at: datetime
