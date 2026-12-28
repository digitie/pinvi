import { useCallback, useMemo, useState } from 'react';
import { FlatList, Modal, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { filterNoticePlans, friendlyErrorText, noticePlanFilters } from '@pinvi/domain';
import type { NoticePlan } from '@pinvi/schemas';
import { api } from '../../../lib/api';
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
import { NoticeDetails } from '../../../components/notice-plans/NoticeDetails';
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
    ({ item }: { item: NoticePlan }) => <PlanCard plan={item} open={setPanel} />,
    [],
  );
  const close = () => setPanel(undefined);
  return (
    <Screen hasHeader scroll={false}>
      <FlatList
        data={visible}
        keyExtractor={(plan) => plan.notice_plan_id}
        renderItem={renderPlan}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 14, paddingBottom: 24 }}
        refreshing={plans.isRefetching}
        onRefresh={() => void plans.refetch()}
        ListHeaderComponent={
          <View className="gap-3">
            <Field
              label="추천 여행 검색"
              value={search}
              onChangeText={setSearch}
              placeholder="여행명, 목적지, 소개 또는 출처"
            />
            <ChipGroup options={[...noticePlanFilters]} value={category} onChange={setCategory} />
          </View>
        }
        ListEmptyComponent={
          plans.isPending ? (
            <Loading />
          ) : plans.isError ? (
            <ErrorView message={friendlyErrorText(plans.error)} onRetry={() => plans.refetch()} />
          ) : (
            <View className="gap-2">
              <Muted>
                {search.trim() ? '검색 결과가 없습니다.' : '표시할 추천 여행이 없습니다.'}
              </Muted>
              <Button
                variant="secondary"
                label="전체 보기"
                onPress={() => {
                  setSearch('');
                  setCategory('all');
                }}
              />
            </View>
          )
        }
      />
      {panel && (
        <Modal visible onRequestClose={close}>
          <Screen>
            <View className="gap-4">
              <View className="flex-row items-center gap-2">
                <Heading className="flex-1">{panel.plan.title}</Heading>
                <Button label="닫기" variant="secondary" onPress={close} />
              </View>
              {panel.mode === 'details' ? (
                <NoticeDetails
                  id={panel.plan.notice_plan_id}
                  copy={(plan) => setPanel({ plan, mode: 'copy' })}
                />
              ) : (
                <NoticeCopy plan={panel.plan} close={close} />
              )}
            </View>
          </Screen>
        </Modal>
      )}
    </Screen>
  );
}

function PlanCard({ plan, open }: { plan: NoticePlan; open: (panel: Panel) => void }) {
  const category = noticePlanFilters.find((entry) => entry.value === plan.category);
  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-2">
        <Subheading className="flex-1">{plan.title}</Subheading>
        <Badge label={category?.label ?? plan.category} />
      </View>
      <Muted>
        {[
          plan.destination ?? '목적지 미정',
          [plan.starts_on, plan.ends_on].filter(Boolean).join(' ~ '),
          plan.source_name,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {plan.summary && <Body>{plan.summary}</Body>}
      <Button
        label="추천 상세·주변 행사"
        variant="secondary"
        onPress={() => open({ plan, mode: 'details' })}
      />
      <Button label="내 여행으로 복사" onPress={() => open({ plan, mode: 'copy' })} />
    </Card>
  );
}
