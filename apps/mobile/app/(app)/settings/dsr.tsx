import { useBack, useDiscardPage } from '../../../lib/useBack';
import { TabPanel } from '../../../components/TabPanel';
import { PeriodField } from '../../../components/PeriodField';
import { SegmentedChoice } from '../../../components/SegmentedChoice';
import { Select } from '../../../components/settings/Select';
import { LegalLinks } from '../../../components/settings/LegalLinks';
import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DsrRequestRecord, DsrRequestType } from '@pinvi/schemas';
import {
  REQUEST_TYPE_OPTIONS,
  REQUEST_TYPE_LABEL,
  DSR_STATUS_LABEL as STATUS_LABEL,
  OPEN_STATUSES,
  DSR_SCOPES,
  buildDsrRequestDetails,
  dsrPeriodError,
} from '@pinvi/domain';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { AccountRequests, RequestFeedback } from '../../../components/AccountRequests';
import {
  Badge,
  Body,
  Button,
  Card,
  ErrorBanner,
  Field,
  Muted,
  Screen,
} from '../../../components/ui';

const requestKey = (userId: string) => ['dsr', userId] as const;

export default function DsrScreen() {
  const { user } = useAuth();
  return user ? <Requests key={user.user_id} userId={user.user_id} /> : null;
}

function Requests({ userId }: { userId: string }) {
  const [tab, setTab] = useState<'new' | 'list'>('new');
  const client = useQueryClient();
  const query = useQuery({
    queryKey: requestKey(userId),
    queryFn: () => api.user.listDsrRequests(100),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const [confirmId, setConfirmId] = useState<string>();
  const withdraw = useMutation({
    mutationFn: (id: string) =>
      api.user.withdrawDsrRequest(id, { reason: '사용자 self-service 철회' }),
    retry: false,
    networkMode: 'always',
    onSuccess: () => {
      setConfirmId(undefined);
      return client.invalidateQueries({ queryKey: requestKey(userId) });
    },
  });
  const cancel = () => {
    if (withdraw.isPending) return;
    setConfirmId(undefined);
    withdraw.reset();
  };
  useBack(tab === 'list' && !!confirmId, cancel);
  return (
    <Screen hasHeader>
      <View className="gap-5">
        <SegmentedChoice
          value={tab}
          onChange={setTab}
          options={[
            { value: 'new', label: '새 요청' },
            { value: 'list', label: '요청 목록' },
          ]}
        />
        <TabPanel visible={tab === 'new'}>
          <NewRequest userId={userId} />
        </TabPanel>
        <TabPanel visible={tab === 'list'} className="gap-3">
          <RequestFeedback
            error={withdraw.error}
            notice={withdraw.isSuccess ? `${withdraw.variables} 요청을 철회했습니다.` : undefined}
          />
          <AccountRequests<DsrRequestRecord>
            title="요청 목록"
            empty="접수한 요청이 없습니다."
            query={query}
          >
            {(items) =>
              items.map((row) => (
                <Card key={row.request_id} className="gap-2 rounded-pv-group!">
                  <Badge
                    label={STATUS_LABEL[row.status]}
                    className="rounded-full! bg-primary-tint! px-3! py-1!"
                  />
                  <Body>{row.request_summary}</Body>
                  <Muted>{row.request_id}</Muted>
                  <Muted>
                    {REQUEST_TYPE_LABEL[row.request_type]} · 마감{' '}
                    {new Date(row.due_at).toLocaleString('ko-KR')}
                  </Muted>
                  {row.response_overdue && <ErrorBanner message="처리 기한이 지났습니다." />}
                  {row.result_summary || row.rejection_reason ? (
                    <Body>{row.result_summary ?? row.rejection_reason}</Body>
                  ) : null}
                  {OPEN_STATUSES.has(row.status) &&
                    (confirmId === row.request_id ? (
                      <>
                        <Body>
                          이 요청을 철회할까요? 철회하면 되돌릴 수 없습니다. 필요하면 새로 요청할 수
                          있습니다.
                        </Body>
                        <Button
                          label="철회 확정"
                          variant="danger"
                          loading={withdraw.isPending}
                          onPress={() => withdraw.mutate(row.request_id)}
                        />
                        <Button
                          label="취소"
                          variant="secondary"
                          disabled={withdraw.isPending}
                          onPress={cancel}
                        />
                      </>
                    ) : (
                      <Button
                        label="철회"
                        variant="secondary"
                        disabled={withdraw.isPending}
                        onPress={() => {
                          withdraw.reset();
                          setConfirmId(row.request_id);
                        }}
                      />
                    ))}
                </Card>
              ))
            }
          </AccountRequests>
        </TabPanel>
      </View>
      <LegalLinks />
    </Screen>
  );
}
const blank = { summary: '', scope: 'profile', periodFrom: '', periodTo: '', note: '' };

function NewRequest({ userId }: { userId: string }) {
  const client = useQueryClient();
  const [type, setType] = useState<DsrRequestType>('access');
  const [form, setForm] = useState(blank);
  const periodError = dsrPeriodError(form.periodFrom, form.periodTo);
  const create = useMutation({
    mutationFn: () =>
      api.user.createDsrRequest({
        request_type: type,
        request_summary: form.summary.trim(),
        request_details: buildDsrRequestDetails(form),
      }),
    retry: false,
    networkMode: 'always',
    onSuccess: () => {
      setForm(blank);
      return client.invalidateQueries({ queryKey: requestKey(userId) });
    },
  });
  useDiscardPage({
    dirty:
      JSON.stringify(form) !== JSON.stringify(blank) || (type !== 'access' && !create.isSuccess),
    busy: create.isPending,
  });
  function edit(patch: Partial<typeof blank>) {
    if (create.isPending) return;
    create.reset();
    setForm((prev) => ({ ...prev, ...patch }));
  }
  return (
    <View className="gap-4">
      <View pointerEvents={create.isPending ? 'none' : 'auto'} className="gap-3">
        <Select label="유형" value={type} options={REQUEST_TYPE_OPTIONS} onChange={setType} />
        <Field
          label="요약"
          value={form.summary}
          maxLength={500}
          onChangeText={(summary) => edit({ summary })}
        />
        <Select
          label="대상 범위"
          value={form.scope}
          options={DSR_SCOPES}
          onChange={(scope) => edit({ scope })}
        />
        <PeriodField
          label="대상 기간 시작(선택)"
          value={form.periodFrom}
          onChangeText={(periodFrom) => edit({ periodFrom })}
        />
        <PeriodField
          label="대상 기간 종료(선택)"
          value={form.periodTo}
          onChangeText={(periodTo) => edit({ periodTo })}
        />
        <ErrorBanner message={periodError} />
        <Field
          label="추가 설명(선택)"
          multiline
          maxLength={1000}
          value={form.note}
          onChangeText={(note) => edit({ note })}
        />
      </View>
      <Button
        label="요청 제출"
        loading={create.isPending}
        disabled={!form.summary.trim() || !!periodError}
        onPress={() => create.mutate()}
      />
      <RequestFeedback
        error={create.error}
        notice={create.data && `${create.data.request_id} 요청을 접수했습니다.`}
      />
    </View>
  );
}
