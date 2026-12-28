import { useRouter } from 'expo-router';
import { FileLock2 } from 'lucide-react-native';
import { SettingsRow } from '../../../components/SettingsRow';
import { PolicyLink } from '../../../components/PolicyLink';
import { LegalLinks } from '../../../components/settings/LegalLinks';
import { Alert, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConsentType, UserConsent } from '@pinvi/schemas';
import { profileRequiredConsents, friendlyErrorText } from '@pinvi/domain';
import { api } from '../../../lib/api';
import { confirmDestructive } from '../../../lib/confirm';
import { CONSENTS_QUERY_KEY } from '../../../lib/consents';
import {
  Badge,
  Body,
  Button,
  ErrorView,
  Heading,
  Loading,
  Muted,
  Screen,
} from '../../../components/ui';

const CONSENTS: { type: ConsentType; label: string; required: boolean; note?: string }[] = [
  { type: 'tos', label: '이용약관', required: true },
  { type: 'privacy', label: '개인정보 처리방침', required: true },
  { type: 'lbs_tos', label: '위치기반서비스 이용약관', required: true },
  {
    type: 'location_collection',
    label: '개인위치정보 수집·이용',
    required: true,
    note: '철회하면 내 위치·주변 검색 등 위치 기능이 비활성화됩니다(위치정보법 제16조).',
  },
  { type: 'demographic_use', label: '인구통계 정보 이용', required: false },
  { type: 'marketing', label: '마케팅·이벤트 수신', required: false },
];

// 필수 약관 철회는 회원 탈퇴 수준이라 본 화면에서는 제외(웹과 동일).
const WITHDRAWABLE: ConsentType[] = ['location_collection', 'demographic_use', 'marketing'];

function statusOf(consents: UserConsent[], type: ConsentType): 'agreed' | 'withdrawn' | 'none' {
  const row = consents.find((c) => c.consent_type === type);
  if (!row) return 'none';
  return row.withdrawn_at ? 'withdrawn' : 'agreed';
}

const STATUS_TEXT: Record<'agreed' | 'withdrawn' | 'none', string> = {
  agreed: '동의함',
  withdrawn: '철회함',
  none: '미동의',
};

/** 동의 관리 — 웹 `(app)/settings/consents` 대응. 현황 확인 + 선택 항목 철회. */
export default function ConsentsSettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const consentsQuery = useQuery({
    queryKey: CONSENTS_QUERY_KEY,
    queryFn: () => api.user.getConsents(),
  });

  const withdrawMutation = useMutation({
    mutationFn: (type: ConsentType) => api.user.withdrawConsent(type),
    // 위치 gate(지도)와 같은 캐시라 철회 즉시 위치 기능이 잠긴다(issue #215/#203).
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY_KEY }),
    onError: (err) => Alert.alert('철회 실패', friendlyErrorText(err)),
  });

  const onWithdraw = (meta: (typeof CONSENTS)[number]) => {
    confirmDestructive({
      title: `${meta.label} 동의 철회`,
      message:
        meta.type === 'location_collection'
          ? '철회하면 내 위치·주변 검색 등 위치 기능이 즉시 비활성화됩니다. 계속할까요?'
          : `${meta.label} 동의를 철회할까요? 관련 기능이 제한될 수 있습니다.`,
      confirmLabel: '철회',
      onConfirm: () => withdrawMutation.mutate(meta.type),
    });
  };

  return (
    <Screen hasHeader>
      <View className="gap-5 py-2">
        <View className="gap-1">
          <Heading className="text-pv-title">약관과 동의</Heading>
          <Body>동의 현황을 확인하고 선택 항목을 철회할 수 있습니다.</Body>
        </View>

        {consentsQuery.isPending ? (
          <Loading />
        ) : consentsQuery.isError ? (
          <ErrorView
            message={friendlyErrorText(consentsQuery.error)}
            onRetry={() => consentsQuery.refetch()}
          />
        ) : (
          <View className="gap-pv-seam overflow-hidden rounded-pv-group">
            {CONSENTS.map((meta) => {
              const slug = profileRequiredConsents.find((doc) => doc.type === meta.type)?.slug;
              const status = statusOf(consentsQuery.data, meta.type);
              const canWithdraw = WITHDRAWABLE.includes(meta.type) && status === 'agreed';
              return (
                <View key={meta.type} className="gap-1 rounded-md bg-surface-soft px-4 py-3">
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Body className="shrink font-pinvi-semibold text-ink">{meta.label}</Body>
                    <Badge label={meta.required ? '필수' : '선택'} />
                    <Badge
                      label={STATUS_TEXT[status]}
                      className={
                        status === 'agreed' ? 'rounded-full! bg-primary-tint!' : 'rounded-full!'
                      }
                    />
                  </View>
                  {meta.note && <Muted>{meta.note}</Muted>}
                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    {slug && (
                      <PolicyLink
                        inline="전문 보기"
                        slug={slug}
                        label={meta.label + ' 전문 보기'}
                      />
                    )}

                    {canWithdraw ? (
                      <Button
                        className="mt-2 self-end"
                        label="철회"
                        variant="danger"
                        loading={
                          withdrawMutation.isPending && withdrawMutation.variables === meta.type
                        }
                        disabled={withdrawMutation.isPending}
                        onPress={() => onWithdraw(meta)}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
        <View className="overflow-hidden rounded-pv-group">
          <SettingsRow
            icon={FileLock2}
            title="개인정보 요청"
            hint="열람 및 정정 등"
            onPress={() => router.push('/settings/dsr')}
          />
        </View>
      </View>
      <LegalLinks />
    </Screen>
  );
}
