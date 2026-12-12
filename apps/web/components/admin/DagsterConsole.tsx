'use client';

import {
  DagsterCatalog,
  OpsOverview,
  ScheduleBoard,
  type OpsDagsterCatalog,
  type OpsEnvelope,
  type OpsOverviewData,
  type OpsScheduleList,
} from '@kor-travel/ui/ops';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { opsActions, readOps } from '@/lib/admin-ops';
import { Button } from '@/components/admin/ui/button';

const list = <T,>(key: keyof T) =>
  z.custom<T>(
    (value) => value != null && typeof value === 'object' && Array.isArray(Reflect.get(value, key)),
  );
const overviewSchema = list<OpsOverviewData>('provided');
const catalogSchema = list<OpsDagsterCatalog>('locations');
const schedulesSchema = list<OpsScheduleList>('items');
const runHref = (runId: string) => `/admin/etl/runs/${encodeURIComponent(runId)}`;

function useDagsterSnapshot<T>(path: string, schema: z.ZodType<T>, keepDagsterData = false) {
  const cache = useQueryClient();
  const queryKey = ['admin', 'ops', path];
  return useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const result = await readOps(path, schema, { signal });
      if (
        keepDagsterData &&
        result.meta.sources?.some(
          (source) => source.name === 'dagster' && source.status === 'unavailable',
        )
      ) {
        const previous = cache.getQueryData<OpsEnvelope<T>>(queryKey);
        if (
          previous?.meta.sources?.some(
            (source) => source.name === 'dagster' && source.status === 'ok',
          )
        ) {
          return { ...previous, lastGood: true };
        }
      }
      return { ...result, lastGood: false };
    },
  });
}

export function DagsterConsole() {
  const overview = useDagsterSnapshot('/overview', overviewSchema);
  const catalog = useDagsterSnapshot('/dagster/catalog', catalogSchema, true);
  const schedules = useDagsterSnapshot('/dagster/schedules', schedulesSchema);

  return (
    <div className="mt-4 grid gap-4">
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        onClick={() => {
          void overview.refetch();
          void catalog.refetch();
          void schedules.refetch();
        }}
      >
        Dagster 갱신
      </Button>
      <OpsOverview
        data={overview.data?.data ?? null}
        meta={overview.data?.meta}
        loading={overview.isPending}
        error={overview.isError ? '운영 개요를 불러오지 못했습니다.' : undefined}
        onRetry={() => void overview.refetch()}
        links={{ run: runHref }}
      />
      {catalog.data?.lastGood && (
        <p role="status" data-slot="dagster-last-good">
          현재 Dagster에 연결할 수 없어 마지막으로 확인한 카탈로그를 표시합니다.
        </p>
      )}
      <DagsterCatalog
        data={catalog.data?.data ?? null}
        meta={catalog.data?.meta}
        loading={catalog.isPending}
        error={catalog.isError ? 'Dagster 카탈로그를 불러오지 못했습니다.' : undefined}
        onRetry={() => void catalog.refetch()}
        links={{ run: runHref }}
      />
      <ScheduleBoard
        items={schedules.data?.data.items ?? null}
        actions={{
          ...opsActions,
          onResult: () => void schedules.refetch(),
        }}
        meta={schedules.data?.meta}
        loading={schedules.isPending}
        error={schedules.isError ? 'Dagster 스케줄을 불러오지 못했습니다.' : undefined}
        onRetry={() => void schedules.refetch()}
        links={{ run: runHref }}
      />
    </div>
  );
}
