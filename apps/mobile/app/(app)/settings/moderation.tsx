import { useBack, useDiscard, useDiscardPage } from '../../../lib/useBack';
import { TabPanel } from '../../../components/TabPanel';
import { SegmentedChoice } from '../../../components/SegmentedChoice';
import { Select } from '../../../components/settings/Select';
import { LegalLinks } from '../../../components/settings/LegalLinks';
import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ContentReportCreateRequestSchema,
  type ContentReportReasonCode,
  type ContentReportRecord,
  type ContentReportTargetType,
} from '@pinvi/schemas';
import {
  TARGET_OPTIONS,
  TARGET_LABEL,
  REASON_OPTIONS,
  REASON_LABEL,
  REPORT_STATUS_LABEL as STATUS_LABEL,
  APPEALABLE,
  EVIDENCE_FIELDS,
  buildReportEvidence,
} from '@pinvi/domain';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { AccountRequests, RequestFeedback } from '../../../components/AccountRequests';
import { Badge, Body, Button, Card, Field, Muted, Screen } from '../../../components/ui';

const requestKey = (userId: string) => ['content-reports', userId] as const;

export default function ModerationScreen() {
  const { user } = useAuth();
  return user ? <Reports key={user.user_id} userId={user.user_id} /> : null;
}

function Reports({ userId }: { userId: string }) {
  const [tab, setTab] = useState<'new' | 'list'>('list');
  const client = useQueryClient();
  const query = useQuery({
    queryKey: requestKey(userId),
    queryFn: () => api.user.listContentReports(100),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const [selected, setSelected] = useState<string>();
  const appeal = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.user.appealContentReport(id, { appeal_reason: reason.trim() }),
    retry: false,
    networkMode: 'always',
    onSuccess: () => {
      setSelected(undefined);
      return client.invalidateQueries({ queryKey: requestKey(userId) });
    },
  });
  return (
    <Screen hasHeader>
      <View className="gap-5">
        <SegmentedChoice
          value={tab}
          onChange={setTab}
          options={[
            { value: 'list', label: '신고 목록' },
            { value: 'new', label: '새 신고' },
          ]}
        />
        <TabPanel visible={tab === 'new'}>
          <NewReport userId={userId} />
        </TabPanel>
        <TabPanel visible={tab === 'list'} className="gap-3">
          <RequestFeedback
            error={appeal.error}
            notice={appeal.data && `${appeal.data.report_id} 신고에 이의제기를 제출했습니다.`}
          />
          <AccountRequests<ContentReportRecord>
            title="신고 목록"
            empty="접수한 신고가 없습니다."
            query={query}
          >
            {(items) =>
              items.map((row) => (
                <Card key={row.report_id} className="gap-2 rounded-pv-group!">
                  <Badge
                    label={STATUS_LABEL[row.status]}
                    className="rounded-full! bg-primary-tint! px-3! py-1!"
                  />
                  <Body>{row.target_id}</Body>
                  <Muted>
                    {TARGET_LABEL[row.target_type]} · {REASON_LABEL[row.reason_code]} · 접수{' '}
                    {new Date(row.created_at).toLocaleString('ko-KR')}
                  </Muted>
                  {row.resolution_summary || row.appeal_summary ? (
                    <Body>{row.resolution_summary ?? row.appeal_summary}</Body>
                  ) : null}
                  {APPEALABLE.has(row.status) &&
                    (selected === row.report_id ? (
                      <Appeal
                        initial={row.appeal_summary ?? ''}
                        busy={appeal.isPending}
                        submit={(reason) => appeal.mutate({ id: row.report_id, reason })}
                        cancel={() => {
                          setSelected(undefined);
                          appeal.reset();
                        }}
                      />
                    ) : (
                      <Button
                        label="이의제기"
                        variant="secondary"
                        disabled={appeal.isPending}
                        onPress={() => {
                          appeal.reset();
                          setSelected(row.report_id);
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

function Appeal({
  initial,
  busy,
  submit,
  cancel,
}: {
  initial: string;
  busy: boolean;
  submit: (reason: string) => void;
  cancel: () => void;
}) {
  const [reason, setReason] = useState(initial);
  const draft = { dirty: reason !== initial, busy };
  const guard = useDiscard(draft);
  const close = () => guard(cancel);
  useBack(true, close);
  useDiscardPage(draft);
  return (
    <>
      <Field
        label="이의제기 사유"
        multiline
        value={reason}
        editable={!busy}
        onChangeText={setReason}
        maxLength={2000}
      />
      <View className="flex-row flex-wrap justify-between gap-2">
        <Muted>개인정보는 적지 마세요.</Muted>
        <Muted>{reason.length}자 / 2,000자</Muted>
      </View>
      <Button
        label="이의제기 제출"
        loading={busy}
        disabled={!reason.trim()}
        onPress={() => submit(reason)}
      />
      <Button label="취소" variant="secondary" disabled={busy} onPress={close} />
    </>
  );
}

const blank = { targetId: '', text: '', field: '', url: '', note: '' };

function validLink(raw: string) {
  if (!raw.trim()) return true;
  try {
    return ['http:', 'https:'].includes(new URL(raw.trim()).protocol);
  } catch {
    return false;
  }
}

function NewReport({ userId }: { userId: string }) {
  const client = useQueryClient();
  const [target, setTarget] = useState<ContentReportTargetType>('trip');
  const [reason, setReason] = useState<ContentReportReasonCode>('privacy');
  const [form, setForm] = useState(blank);
  const invalidId = !ContentReportCreateRequestSchema.shape.target_id.safeParse(
    form.targetId.trim(),
  ).success;
  const invalidUrl = !validLink(form.url);
  const create = useMutation({
    mutationFn: () =>
      api.user.createContentReport({
        target_type: target,
        target_id: form.targetId.trim(),
        reason_code: reason,
        reason_text: form.text.trim(),
        evidence: buildReportEvidence(form),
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
      JSON.stringify(form) !== JSON.stringify(blank) ||
      ((target !== 'trip' || reason !== 'privacy') && !create.isSuccess),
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
        <Select
          label="대상"
          value={target}
          options={TARGET_OPTIONS}
          onChange={(next) => {
            setTarget(next);
            edit({ field: '' });
          }}
        />
        <Field
          label="대상 ID"
          autoCapitalize="none"
          value={form.targetId}
          error={form.targetId && invalidId ? 'UUID 형식의 대상 ID를 입력하세요.' : undefined}
          onChangeText={(targetId) => edit({ targetId })}
        />
        <Select label="사유" value={reason} options={REASON_OPTIONS} onChange={setReason} />
        <Field
          label="신고 내용"
          value={form.text}
          multiline
          maxLength={2000}
          onChangeText={(text) => edit({ text })}
        />
        <Select
          label="문제가 된 부분(선택)"
          options={[{ value: '', label: '선택 안 함' }, ...(EVIDENCE_FIELDS[target] ?? [])]}
          value={form.field}
          onChange={(field) => edit({ field })}
        />
        <Field
          label="관련 링크(선택)"
          keyboardType="url"
          autoCapitalize="none"
          value={form.url}
          error={invalidUrl ? 'http 또는 https 링크를 입력하세요.' : undefined}
          onChangeText={(url) => edit({ url })}
        />
        <Field
          label="추가 설명(선택)"
          multiline
          maxLength={1000}
          value={form.note}
          onChangeText={(note) => edit({ note })}
        />
      </View>
      <Button
        label="신고 접수"
        disabled={invalidId || invalidUrl || !form.text.trim()}
        loading={create.isPending}
        onPress={() => create.mutate()}
      />
      <RequestFeedback
        error={create.error}
        notice={create.data && `${create.data.report_id} 신고를 접수했습니다.`}
      />
    </View>
  );
}
