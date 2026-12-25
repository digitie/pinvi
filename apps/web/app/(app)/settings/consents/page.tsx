'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LoadFailure } from '@/components/app/LoadFailure';
import { Loader2, ShieldCheck } from 'lucide-react';
import { userApi } from '@pinvi/api-client';
import type { ConsentType, UserConsent } from '@pinvi/schemas';
import { apiClient } from '@/lib/api';
import { invalidateLocationConsent } from '@/lib/locationConsent';
import { CONSENT_LEGAL_SLUG } from '@/lib/legalDocs';
import { pendingProps } from '@kor-travel/ui/pending';

interface ConsentMeta {
  type: ConsentType;
  label: string;
  required: boolean;
  note?: string;
}

const CONSENTS: ConsentMeta[] = [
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

// 철회 가능 항목(필수 약관 철회 = 회원 탈퇴 수준이라 본 화면에서는 제외).
const WITHDRAWABLE: ConsentType[] = ['location_collection', 'demographic_use', 'marketing'];

type ConsentStatus = 'agreed' | 'withdrawn' | 'none' | 'unknown';

const STATUS_LABEL: Record<ConsentStatus, string> = {
  agreed: '동의함',
  withdrawn: '철회함',
  none: '미동의',
  unknown: '확인하지 못했습니다',
};

/** 목록을 받지 못했으면(null) 동의하지 않은 것이 아니라 모르는 것이다. */
function statusOf(consents: UserConsent[] | null, type: ConsentType): ConsentStatus {
  if (consents == null) return 'unknown';
  const row = consents.find((c) => c.consent_type === type);
  if (!row) return 'none';
  return row.withdrawn_at ? 'withdrawn' : 'agreed';
}

export default function ConsentsSettingsPage() {
  const [consents, setConsents] = useState<UserConsent[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ConsentType | null>(null);

  const reload = useCallback(async () => {
    try {
      setConsents(await userApi(apiClient).getConsents());
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '동의 정보를 불러오지 못했습니다.'));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        await reload();
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const withdraw = async (type: ConsentType) => {
    setPending(type);
    setError(null);
    try {
      await userApi(apiClient).withdrawConsent(type);
      // 지도의 위치 동의 캐시를 즉시 무효화한다 — 철회 후 60초 동안 stale 'granted'가 남으면
      // 지도로 돌아갔을 때 좌표를 취득하게 된다(LBS 제16조).
      invalidateLocationConsent();
      // 다시 읽기에 실패해도 방금 철회한 항목이 "동의함"으로 남지 않게 한다.
      const withdrawnAt = new Date().toISOString();
      setConsents(
        (prev) =>
          prev?.map((row) =>
            row.consent_type === type ? { ...row, withdrawn_at: withdrawnAt } : row,
          ) ?? null,
      );
      await reload();
    } catch (err) {
      setError(publicErrorText(err, '철회에 실패했습니다.'));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="border-b border-hairline pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-ink md:text-3xl">
          <ShieldCheck className="h-6 w-6 text-primary" aria-hidden="true" />
          동의 관리
        </h1>
        <p className="mt-1 text-sm text-muted">
          동의 현황을 확인하고 선택 항목을 철회할 수 있습니다.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
          data-testid="consents-error"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {loadError && (
        <LoadFailure message={loadError} onRetry={reload} testId="consents-load-error" />
      )}

      {loading ? (
        <div className="flex min-h-32 items-center justify-center rounded-sm border border-hairline bg-canvas text-sm text-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          불러오는 중…
        </div>
      ) : (
        <ul className="space-y-2" data-testid="consents-list">
          {CONSENTS.map((meta) => {
            const status = statusOf(consents, meta.type);
            const canWithdraw = WITHDRAWABLE.includes(meta.type) && status === 'agreed';
            return (
              <li
                key={meta.type}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-hairline bg-canvas p-4"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    {meta.label}
                    <span className="rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs font-medium text-muted">
                      {meta.required ? '필수' : '선택'}
                    </span>
                    {CONSENT_LEGAL_SLUG[meta.type] && (
                      <Link
                        href={`/legal/${CONSENT_LEGAL_SLUG[meta.type]}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-legal-link underline"
                        data-testid={`legal-link-${meta.type}`}
                      >
                        전문 보기
                      </Link>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {STATUS_LABEL[status]}
                    {meta.note ? ` · ${meta.note}` : ''}
                  </p>
                </div>
                {canWithdraw && (
                  <button
                    type="button"
                    onClick={() => void withdraw(meta.type)}
                    {...pendingProps(pending === meta.type)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-sm border border-hairline px-3 text-sm font-semibold text-muted hover:bg-error-bg hover:text-error-text disabled:opacity-50 aria-disabled:cursor-wait"
                  >
                    {pending === meta.type && (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    )}
                    철회
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
