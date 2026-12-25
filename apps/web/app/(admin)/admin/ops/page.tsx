'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { OpsDashboard, opsNavLabel, opsStatus } from '@kor-travel/ui/ops';
import { PipelineAccess, usePipelineSnapshot } from '@/components/admin/OpsPipeline';
import { useState } from 'react';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { PinviStatusPanels } from '@/components/admin/OpsSystemPanels';
import { overviewSchema, runHref, failureHref } from '@/lib/admin-ops-pipeline';
import { OPS_ROUTES } from '@/lib/admin-ops-menu';
import { Button } from '@/components/admin/ui/button';
import { adminFixedErrorText } from '@/lib/errorText';

function Overview() {
  const [search, setSearch] = useState('');
  const {
    query: { data: response, isError, error, refetch },
    status,
  } = usePipelineSnapshot('/overview', overviewSchema, ['dagster.run', 'failure.signature'], {
    refetchInterval: 30000,
  });
  if (isError && !response)
    return (
      <p role="alert">
        <ErrorText>{adminFixedErrorText(error, '운영 개요를 불러오지 못했습니다.')}</ErrorText>{' '}
        <Button onClick={() => void refetch()}>다시 시도</Button>
      </p>
    );
  if (!response) return <p role="status">운영 개요를 불러오는 중입니다.</p>;
  const { data, meta } = response;
  const available = data.dependencies?.some((dep) => dep.name === 'dagster' && dep.status === 'ok');
  const sample = available ? data.running_runs?.items : undefined;
  const running = sample?.filter((run) => run.status === 'STARTED');
  const matches = (name: string) => name.toLowerCase().includes(search.toLowerCase());
  const label = search ? '검색 결과' : '미리보기';
  const dashboard = (
    <OpsDashboard
      meta={meta}
      refreshLabel="30초마다 갱신"
      sources={{
        failures: ['postgres'],
        running: ['dagster'],
        queued: ['dagster'],
        runs: ['dagster'],
        app: ['dagster'],
      }}
      search={{ label: '미리보기에서 작업명 검색', submit: setSearch }}
      summary={{
        running: {
          value: running?.length ?? null,
          note: '활성 실행 표본 내',
          href: OPS_ROUTES.dagster,
        },
        queued: {
          value: sample?.filter((run) => run.status === 'QUEUED').length ?? null,
          note: '활성 실행 표본 내',
        },
      }}
      runLabel={label + ' · 실행 중'}
      runs={
        running
          ?.filter((run) => matches(run.job_key))
          .map((run) => ({
            id: run.run_id,
            job: run.job_key,
            at: run.started_at,
            elapsedMs: run.elapsed_ms,
            status: opsStatus('run', run.status),
            href: runHref(run.run_id),
          })) ?? null
      }
      failureLabel={label + ' · 미확인 실패'}
      failuresHref={OPS_ROUTES.failures}
      failures={
        data.open_signatures?.items
          .filter((item) => !search || item.job_keys.some(matches))
          .map((item) => ({
            id: item.signature,
            href: failureHref(item.signature),
            job: item.job_keys.join(', ') || '작업 미확인',
            at: item.last_seen_at,
            status: { label: '미확인', tone: 'warning' },
            repeats: '24시간 ' + item.count_24h + '건',
          })) ?? null
      }
      app={
        available
          ? {
              name: 'PinVi',
              status: { label: 'Dagster 조회 성공', tone: 'success' },
              href: OPS_ROUTES.dagster,
            }
          : null
      }
    />
  );
  return (
    <>
      {status}
      {isError && (
        <p role="alert">
          <ErrorText>{adminFixedErrorText(error, '운영 개요를 갱신하지 못했습니다.')}</ErrorText>{' '}
          <Button onClick={() => void refetch()}>다시 시도</Button>
        </p>
      )}
      {dashboard}
    </>
  );
}

export default function OverviewPage() {
  return (
    <AdminPage title={opsNavLabel('overview')}>
      <PipelineAccess capability="overview">
        <Overview />
        <Section title="발송·보존 처리 상태">
          <PinviStatusPanels />
        </Section>
      </PipelineAccess>
    </AdminPage>
  );
}
