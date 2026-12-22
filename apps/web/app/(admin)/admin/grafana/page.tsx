'use client';

import { AdminPage, Section } from '@/components/admin/AdminPage';
import {
  DEFAULT_GRAFANA_DASHBOARD_PATH,
  GRAFANA_DASHBOARDS,
  buildGrafanaEmbedUrl,
  getGrafanaOrigin,
  grafanaEmbedSandbox,
} from '@/lib/admin/grafana';
import { ApiClient, ApiError, adminApi } from '@pinvi/api-client';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

type GrafanaHealthStatus = 'checking' | 'ok' | 'degraded' | 'denied';

const apiClient = new ApiClient({
  baseUrl: process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801',
});

const healthTone: Record<GrafanaHealthStatus, string> = {
  checking: 'border-amber-200 bg-amber-50 text-amber-800',
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  degraded: 'border-rose-200 bg-rose-50 text-rose-800',
  denied: 'border-hairline bg-surface-soft text-muted',
};

const healthLabel: Record<GrafanaHealthStatus, string> = {
  checking: '확인 중',
  ok: '정상',
  degraded: '강등',
  denied: '볼 권한이 없습니다',
};

/** 상태 API는 권한이 없는 역할에 404 `RESOURCE_NOT_FOUND`를 준다(`require_role`). Grafana 장애와 구분한다. */
function isHealthDenied(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.status === 403 || (error.status === 404 && error.code === 'RESOURCE_NOT_FOUND'))
  );
}

function subscribeOrigin() {
  return () => undefined;
}
function browserOrigin() {
  return window.location.origin;
}
function serverOrigin() {
  return null;
}

export default function AdminGrafanaPage() {
  const [dashboardPath, setDashboardPath] = useState(
    () => process.env.NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH?.trim() || DEFAULT_GRAFANA_DASHBOARD_PATH,
  );
  const grafanaUrl = useMemo(
    () =>
      buildGrafanaEmbedUrl({
        baseUrl: process.env.NEXT_PUBLIC_GRAFANA_URL,
        dashboardPath,
      }),
    [dashboardPath],
  );
  const grafanaOrigin = useMemo(() => getGrafanaOrigin(grafanaUrl), [grafanaUrl]);
  const embeddingOrigin = useSyncExternalStore(subscribeOrigin, browserOrigin, serverOrigin);
  const sameOrigin = embeddingOrigin === grafanaOrigin;
  const [frameKey, setFrameKey] = useState(0);
  const [healthMessage, setHealthMessage] = useState('Grafana health 확인 중');
  const [healthStatus, setHealthStatus] = useState<GrafanaHealthStatus>('checking');

  useEffect(() => {
    const controller = new AbortController();
    adminApi(apiClient)
      .getGrafanaHealth({ signal: controller.signal })
      .then((payload) => {
        if (controller.signal.aborted) return;
        setHealthMessage(payload.message);
        setHealthStatus(payload.status);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isHealthDenied(error)) {
          setHealthMessage('Grafana 상태는 admin·operator 계정만 볼 수 있습니다.');
          setHealthStatus('denied');
          return;
        }
        setHealthMessage('Grafana health 확인 필요');
        setHealthStatus('degraded');
      });
    return () => controller.abort();
  }, [frameKey]);

  const refresh = () => {
    setHealthStatus('checking');
    setFrameKey((value) => value + 1);
  };

  return (
    <AdminPage
      title="Grafana"
      description="운영 대시보드 iframe embed와 Grafana health probe."
      actions={
        <>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
            data-testid="admin-grafana-refresh"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            새로고침
          </button>
          <a
            href={grafanaUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 text-sm font-semibold text-on-primary"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />새 창
          </a>
        </>
      }
    >
      <Section title="상태">
        <div className="grid gap-3 text-sm md:grid-cols-[180px_1fr]">
          <div
            className={`rounded-sm border px-3 py-2 font-semibold ${healthTone[healthStatus]}`}
            data-testid="admin-grafana-health-status"
          >
            {healthLabel[healthStatus]}
          </div>
          <div className="min-w-0 text-muted" data-testid="admin-grafana-health-message">
            {healthMessage} · {grafanaOrigin}
          </div>
        </div>
      </Section>

      <Section title="Dashboard">
        <div className="flex flex-wrap gap-2" data-testid="admin-grafana-dashboard-list">
          {GRAFANA_DASHBOARDS.map((dashboard) => {
            const selected = dashboard.path === dashboardPath;
            return (
              <button
                key={dashboard.key}
                type="button"
                onClick={() => {
                  setDashboardPath(dashboard.path);
                  refresh();
                }}
                className={`h-9 rounded-sm border px-3 text-sm font-semibold ${
                  selected
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-hairline bg-canvas text-ink hover:bg-surface-soft'
                }`}
                data-testid={`admin-grafana-dashboard-${dashboard.key}`}
              >
                {dashboard.label}
              </button>
            );
          })}
        </div>
      </Section>

      <section className="h-[calc(100dvh-220px)] min-h-[560px] overflow-hidden rounded-sm border border-hairline bg-canvas">
        {sameOrigin && (
          <p role="alert" className="p-4 text-sm text-error-text">
            Grafana는 별도 origin으로 설정해 주세요. 같은 origin에서는 대시보드 스크립트를
            제한합니다.{' '}
            <a href={grafanaUrl} target="_blank" rel="noopener noreferrer" className="underline">
              새 탭에서 열기
            </a>
          </p>
        )}
        {embeddingOrigin && (
          <iframe
            key={frameKey}
            src={grafanaUrl}
            title="Pinvi Grafana"
            className="h-full w-full border-0"
            sandbox={grafanaEmbedSandbox(embeddingOrigin, grafanaOrigin)}
            referrerPolicy="no-referrer"
            data-testid="admin-grafana-frame"
          />
        )}
      </section>

      <Section title="Embed">
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-normal text-muted">origin</dt>
            <dd className="mt-1 break-all text-ink" data-testid="admin-grafana-origin">
              {grafanaOrigin}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-normal text-muted">
              dashboard
            </dt>
            <dd className="mt-1 break-all text-ink" data-testid="admin-grafana-dashboard-path">
              {grafanaUrl}
            </dd>
          </div>
        </dl>
      </Section>
    </AdminPage>
  );
}
