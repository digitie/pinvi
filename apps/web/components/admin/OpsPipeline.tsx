'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import {
  OpsLiveBadge,
  OpsLiveRejection,
  useOpsScreenLive,
  type OpsActionHandlers,
  type OpsActionResolve,
  type OpsAllowedAction,
  type OpsEnvelope,
  type OpsMeta,
} from '@kor-travel/ui/ops';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { z } from 'zod';
import {
  getOpsTicket,
  opsActions,
  opsLiveUrl,
  opsResolveAction,
  pollOps,
  readOps,
} from '@/lib/admin-ops';
import {
  adminIdentityQuery,
  canReadOps,
  isAdmin as hasAdmin,
  parsePinviAdminIdentity,
  useAdminIdentity,
} from '@/lib/admin-identity';
import { adminOpsScope, adminOpsSession } from '@/lib/admin-ops-session';
import { adminFixedErrorText } from '@/lib/errorText';
import { Button } from '@/components/admin/ui/button';

const capabilities = z.object({
  capabilities: z.array(z.string()),
  actions: z.array(z.string()),
  topics: z.array(z.string()),
});

type Access = {
  scope: string;
  topics: ReadonlySet<string>;
  capabilities: string[];
  actions: OpsActionHandlers;
  /** 결과 미상 동작의 운영자 확정. 보내기 직전 세션·권한을 다시 확인한다. */
  resolve: OpsActionResolve;
  allowed: (
    actions: OpsAllowedAction[],
    kind: 'failure' | 'schedule' | 'sensor' | 'run',
  ) => OpsAllowedAction[];
};

const PipelineContext = createContext<Access | null>(null);

export function PipelineAccess({
  capability,
  children,
}: {
  capability: 'overview' | 'dagster' | 'failures' | 'collections';
  children: ReactNode;
}) {
  // 셸(layout)이 받아 둔 identity를 읽는다(여기서 다시 받지 않는다). 역할은 공용 해석 결과로만 판단한다(AC-17).
  const { identity: me, roles } = useAdminIdentity({ enabled: false });
  const permitted = me?.user_id && canReadOps(roles);
  const identity = JSON.stringify([me?.user_id, roles.roles]);
  // 같은 계정도 세션 재확인으로 다시 마운트되면 이전 응답·초안을 재사용하지 않는다.
  const session = JSON.stringify([useId(), identity]);
  const query = useQuery({
    queryKey: ['admin', 'ops', 'capabilities', session],
    enabled: !!permitted,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => readOps('/capabilities', capabilities, { signal }),
  });
  const grants = query.isSuccess ? query.data.data : undefined;
  const granted = grants?.capabilities.includes(capability);
  const scope = adminOpsScope(session, grants);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    return () => controller.abort();
  }, [scope]);
  const { refetch } = query;
  const isAdmin = hasAdmin(roles);
  const access = useMemo<Access | null>(() => {
    if (!grants || !granted) return null;
    const permits = (action: string) =>
      grants.actions.includes(action) && (action !== 'run.force_terminate' || isAdmin);

    async function verified<T>(send: () => Promise<T>, action?: string) {
      const signal = active.current?.signal;
      if (!signal || signal.aborted) throw new Error('세션 만료');
      const current = await adminIdentityQuery()
        .queryFn()
        .catch(() => null);
      signal.throwIfAborted();
      if (
        !current ||
        JSON.stringify([current.user_id, parsePinviAdminIdentity(current).roles]) !== identity ||
        (action && !permits(action))
      ) {
        adminOpsSession.invalidate();
        throw new Error('운영 권한을 다시 확인하세요.');
      }
      // 확인창을 열어 둔 동안 회수된 명령은 전송하지 않는다.
      if (action) {
        const latest = await refetch();
        signal.throwIfAborted();
        if (
          !latest.isSuccess ||
          !latest.data.data.capabilities.includes(capability) ||
          !latest.data.data.actions.includes(action)
        ) {
          throw new Error('운영 권한을 다시 확인하세요.');
        }
      }
      const result = await send();
      signal.throwIfAborted();
      return result;
    }

    return {
      scope,
      capabilities: grants.capabilities,
      topics: new Set(grants.capabilities.includes('live') ? grants.topics : []),
      allowed: (items, kind) =>
        (items ?? []).filter(({ action }) => action.startsWith(kind + '.') && permits(action)),
      actions: {
        run: (intent) => verified(() => opsActions.run(intent), intent.action),
        checkStatus: (id) => verified(() => opsActions.checkStatus(id)),
      },
      resolve: (actionId, body) => verified(() => opsResolveAction(actionId, body)),
    };
  }, [capability, granted, grants, identity, isAdmin, refetch, scope]);

  if (!permitted) return <p role="alert">운영 콘솔 조회 권한이 없습니다.</p>;
  if (query.isPending) return <p role="status">운영 권한을 확인하는 중입니다.</p>;
  if (query.isError)
    return (
      <p role="alert">
        <ErrorText>
          {adminFixedErrorText(query.error, '운영 권한을 확인하지 못했습니다.')}
        </ErrorText>{' '}
        <Button onClick={() => void query.refetch()}>다시 시도</Button>
      </p>
    );
  if (!grants || !granted) return <p role="alert">운영 콘솔 조회 권한이 없습니다.</p>;
  return (
    <PipelineContext.Provider key={scope} value={access}>
      {children}
    </PipelineContext.Provider>
  );
}

export function usePipelineAccess() {
  const access = useContext(PipelineContext);
  if (!access) throw new Error('운영 권한 확인이 필요합니다.');
  return access;
}

export function usePipelineSnapshot<T>(
  path: string,
  schema: z.ZodType<T>,
  topics: string[],
  {
    enabled = true,
    keepCatalog = false,
    refetchInterval,
  }: {
    enabled?: boolean;
    keepCatalog?: boolean;
    refetchInterval?: number;
  } = {},
) {
  const access = usePipelineAccess();
  const cache = useQueryClient();
  const queryKey = ['admin', 'ops', access.scope, path];
  const query = useQuery({
    enabled,
    queryKey,
    gcTime: 0,
    retry: false,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const result = await readOps(path, schema, { signal });
      if (
        keepCatalog &&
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
          // 카탈로그만 보존하고 원장 재개 위치는 새 조회에서 받는다.
          return {
            data: previous.data,
            meta: {
              ...previous.meta,
              live_cursor: result.meta.live_cursor,
              ledger_id: result.meta.ledger_id,
            },
            lastGood: true,
          };
        }
      }
      return { ...result, lastGood: false };
    },
  });
  const actions: OpsActionHandlers = {
    ...access.actions,
    onResult: ({ result }) => {
      if (result === 'accepted' || result === 'unchanged') void query.refetch();
    },
  };
  return {
    query,
    actions,
    allowed: access.allowed,
    status:
      enabled && query.data ? (
        <PipelineLive key={path} topics={topics} meta={query.data.meta} refetch={query.refetch} />
      ) : null,
  };
}

export function PipelineLive({
  topics,
  meta,
  refetch,
  runId,
}: {
  topics: string[];
  meta: OpsMeta;
  refetch: (options?: { throwOnError: boolean }) => Promise<{ data?: { meta: OpsMeta } | null }>;
  runId?: string;
}) {
  const access = usePipelineAccess();
  const subscriptions = topics
    .filter((topic) => access.topics.has(topic))
    .map((topic) => ({
      topic,
      name: topic.replace('.', '_'),
      filter: runId ? { run_id: runId } : undefined,
    }));
  const enabled = !!(subscriptions.length && meta.live_cursor && meta.ledger_id);
  const live = useOpsScreenLive(
    { url: opsLiveUrl, getTicket: getOpsTicket, poll: pollOps },
    {
      enabled,
      sessionKey: access.scope,
      meta,
      topics: subscriptions,
      onDenied: adminOpsSession.invalidate,
      async refetch() {
        const fresh = await refetch({ throwOnError: true });
        return fresh.data?.meta;
      },
    },
  );
  if (!subscriptions.length) return null;
  if (!enabled)
    return <OpsLiveRejection reason="error:SNAPSHOT_INVALID" retry={() => void refetch()} />;
  if (live.rejected) return <OpsLiveRejection reason={live.rejected} retry={live.retry} />;
  return <OpsLiveBadge state={live.state} lastUpdatedAt={live.lastEventAt ?? meta.generated_at} />;
}
