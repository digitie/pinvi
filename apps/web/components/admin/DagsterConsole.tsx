'use client';

import {
  DagsterCatalog,
  OpsOverview,
  ScheduleBoard,
  type OpsDagsterCatalog,
  type OpsScheduleList,
} from '@kor-travel/ui/ops';
import { PipelineAccess, usePipelineAccess, usePipelineSnapshot } from './OpsPipeline';
import { overviewSchema, runHref, opsList, failureHref } from '@/lib/admin-ops-pipeline';
import { Button } from '@/components/admin/ui/button';

const catalogSchema = opsList<OpsDagsterCatalog>('locations');
const schedulesSchema = opsList<OpsScheduleList>('items');

type DagsterView = 'etl' | 'dagster' | 'schedules';

export function DagsterConsole({ view = 'etl' }: { view?: DagsterView }) {
  return (
    <PipelineAccess capability="dagster">
      <Panels view={view} />
    </PipelineAccess>
  );
}

function Panels({ view }: { view: DagsterView }) {
  const { capabilities } = usePipelineAccess();
  const showOverview = view === 'etl' && capabilities.includes('overview');
  const showCatalog = view !== 'schedules';
  const showSchedules = view !== 'dagster';
  const { query: overview, status: overviewStatus } = usePipelineSnapshot(
    '/overview',
    overviewSchema,
    ['dagster.run', 'failure.signature'],
    { enabled: showOverview },
  );
  const { query: catalog, status: catalogStatus } = usePipelineSnapshot(
    '/dagster/catalog',
    catalogSchema,
    ['dagster.run', 'failure.signature', 'dagster.schedule', 'dagster.sensor'],
    { enabled: showCatalog, keepCatalog: true },
  );
  const {
    query: schedules,
    status: scheduleStatus,
    actions,
    allowed,
  } = usePipelineSnapshot(
    '/dagster/schedules',
    schedulesSchema,
    ['dagster.schedule', 'dagster.sensor'],
    { enabled: showSchedules },
  );

  return (
    <div className="mt-4 grid gap-4">
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        onClick={() => {
          if (showOverview) void overview.refetch();
          if (showCatalog) void catalog.refetch();
          if (showSchedules) void schedules.refetch();
        }}
      >
        Dagster 갱신
      </Button>
      {overviewStatus}
      {showOverview && (
        <OpsOverview
          data={overview.data?.data ?? null}
          meta={overview.data?.meta}
          loading={overview.isPending}
          error={overview.isError ? '운영 개요를 불러오지 못했습니다.' : undefined}
          onRetry={() => void overview.refetch()}
          links={{ run: runHref, signature: failureHref }}
        />
      )}
      {catalogStatus}
      {showCatalog && catalog.data?.lastGood && (
        <p role="status" data-slot="dagster-last-good">
          현재 Dagster에 연결할 수 없어 마지막으로 확인한 카탈로그를 표시합니다.
        </p>
      )}
      {showCatalog && (
        <DagsterCatalog
          data={catalog.data?.data ?? null}
          meta={catalog.data?.meta}
          loading={catalog.isPending}
          error={catalog.isError ? 'Dagster 카탈로그를 불러오지 못했습니다.' : undefined}
          onRetry={() => void catalog.refetch()}
          links={{ run: runHref }}
        />
      )}
      {scheduleStatus}
      {showSchedules && (
        <ScheduleBoard
          items={
            schedules.data?.data.items.map((item) => ({
              ...item,
              allowed_actions: allowed(item.allowed_actions, item.kind),
            })) ?? null
          }
          actions={actions}
          snapshotVersion={schedules.data?.meta.request_id}
          meta={schedules.data?.meta}
          loading={schedules.isPending}
          error={schedules.isError ? 'Dagster 스케줄을 불러오지 못했습니다.' : undefined}
          onRetry={() => void schedules.refetch()}
          links={{ run: runHref }}
        />
      )}
    </div>
  );
}
