import { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, RefreshCw, Search } from 'lucide-react-native';
import { FlatList, Modal, View } from 'react-native';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { filterNoticePlans, friendlyErrorText, noticePlanFilters } from '@pinvi/domain';
import type { NoticePlan } from '@pinvi/schemas';
import { api } from '../../../lib/api';
import { useDiscard } from '../../../lib/useBack';
import { useSteps } from '../../../lib/useSteps';
import {
  Badge,
  Body,
  Button,
  Card,
  ChipGroup,
  ErrorView,
  Field,
  Heading,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../../components/ui';
import { AppBar, BarIcon } from '../../../components/AppBar';
import { NoticeDetails } from '../../../components/notice-plans/NoticeDetails';
import { NOTICE_COPY_KEY } from '../../../lib/noticeCopyKey';
import { NoticeCopy } from '../../../components/notice-plans/NoticeCopy';

type Category = (typeof noticePlanFilters)[number]['value'];
type Panel = { plan: NoticePlan; mode: 'details' | 'copy' };

export default function NoticePlansScreen() {
  const [category, setCategory] = useState<Category>('all');
  const [search, setSearch] = useState('');
  const [panel, setPanel] = useState<Panel>();
  const filter = category === 'all' ? undefined : category;
  const plans = useQuery({
    queryKey: queryKeys.noticePlans.list({ category: filter }),
    queryFn: () => api.noticePlans.list({ category: filter, limit: 100 }),
  });
  const visible = useMemo(() => filterNoticePlans(plans.data ?? [], search), [plans.data, search]);
  const renderPlan = useCallback(
    ({ item, index }: { item: NoticePlan; index: number }) => (
      <PlanCard featured={index === 0} plan={item} open={setPanel} />
    ),
    [],
  );
  const filtering = Boolean(search.trim()) || category !== 'all';
  return (
    <Screen scroll={false} contentClassName="px-0! py-0!">
      <AppBar title="추천 여행">
        <BarIcon
          icon={RefreshCw}
          label="새로고침"
          disabled={plans.isRefetching}
          onPress={() => void plans.refetch()}
        />
      </AppBar>
      <FlatList
        data={visible}
        keyExtractor={(plan) => plan.notice_plan_id}
        renderItem={renderPlan}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 4, paddingHorizontal: 16, paddingBottom: 24 }}
        refreshing={plans.isRefetching}
        onRefresh={() => void plans.refetch()}
        ListHeaderComponent={
          <View className="gap-3">
            {(!!plans.data?.length || !!search) && (
              <Field
                icon={Search}
                label="추천 여행 검색"
                value={search}
                onChangeText={setSearch}
                placeholder="여행명, 목적지, 소개 또는 출처"
              />
            )}
            <ChipGroup options={[...noticePlanFilters]} value={category} onChange={setCategory} />
            <Muted className="mb-2">
              공공 공지·행사에서 만든 일정을 내 여행으로 복사해 쓸 수 있어요.
            </Muted>
          </View>
        }
        ListEmptyComponent={
          plans.isPending ? (
            <Loading />
          ) : plans.isError ? (
            <ErrorView message={friendlyErrorText(plans.error)} onRetry={() => plans.refetch()} />
          ) : (
            <Card>
              <Body className="font-bold">
                {search.trim() ? '검색 결과가 없습니다.' : '표시할 추천 여행이 없습니다.'}
              </Body>
              {!filtering ? (
                <Muted>공개된 추천 여행이 생기면 이곳에 나타납니다.</Muted>
              ) : (
                <Button
                  variant="secondary"
                  label="전체 보기"
                  onPress={() => {
                    setSearch('');
                    setCategory('all');
                  }}
                />
              )}
            </Card>
          )
        }
      />
      {panel && (
        <PlanDialog
          key={panel.plan.notice_plan_id + panel.mode}
          first={panel}
          onClose={() => setPanel(undefined)}
        />
      )}
    </Screen>
  );
}

/** 추천 상세와 복사. 상세에서 복사로 갔으면 상세로 돌아간다. */
function PlanDialog({ first, onClose }: { first: Panel; onClose: () => void }) {
  const { step: panel, go, back } = useSteps(first);
  const draftRef = useRef({ dirty: false, busy: false });
  const busy = useIsMutating({ mutationKey: NOTICE_COPY_KEY }) > 0;
  const guard = useDiscard(() => draftRef.current);
  const close = () => guard(back ?? onClose);
  return (
    <Modal visible onRequestClose={close}>
      <Screen>
        <View className="gap-4">
          <View className="flex-row items-center gap-2">
            <Heading className="flex-1">{panel.plan.title}</Heading>
            <Button label="닫기" variant="secondary" disabled={busy} onPress={close} />
          </View>
          {panel.mode === 'details' ? (
            <NoticeDetails
              id={panel.plan.notice_plan_id}
              copy={(plan) => go({ plan, mode: 'copy' })}
            />
          ) : (
            <NoticeCopy plan={panel.plan} close={onClose} draftRef={draftRef} />
          )}
        </View>
      </Screen>
    </Modal>
  );
}

function PlanCard({
  plan,
  open,
  featured,
}: {
  featured: boolean;
  plan: NoticePlan;
  open: (panel: Panel) => void;
}) {
  const category = noticePlanFilters.find((entry) => entry.value === plan.category);
  return (
    <View
      className={
        featured
          ? 'mb-2 gap-3 rounded-xl bg-cta p-5'
          : 'gap-2 rounded-pv-control bg-surface-soft p-4'
      }
    >
      <View className="flex-row items-center gap-2">
        <Subheading className={featured ? 'flex-1 text-2xl! text-on-primary!' : 'flex-1'}>
          {plan.title}
        </Subheading>
        <Badge label={category?.label ?? plan.category} />
      </View>
      <Muted className={featured ? 'text-on-primary!' : undefined}>
        {[
          plan.destination ?? '목적지 미정',
          [plan.starts_on, plan.ends_on].filter(Boolean).join(' ~ '),
          plan.source_name,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {plan.summary && (
        <Body className={featured ? 'text-on-primary!' : undefined}>{plan.summary}</Body>
      )}
      <Button
        icon={ArrowUpRight}
        label="추천 상세·주변 행사"
        variant="secondary"
        onPress={() => open({ plan, mode: 'details' })}
      />
      <Button
        variant={featured ? 'secondary' : 'ghost'}
        label="내 여행으로 복사"
        onPress={() => open({ plan, mode: 'copy' })}
      />
    </View>
  );
}
