'use client';

import { useState, useEffect } from 'react';
import { userApi } from '@pinvi/api-client';
import type { TravelNotificationList } from '@pinvi/schemas';
import { apiClient } from '@/lib/api';
import { SettingsSection } from '@/components/app/SettingsSurface';
import { buttonClassName } from '@/components/ui/button-styles';

const sentAt = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'short',
  timeStyle: 'medium',
});

const kinds: Record<string, string> = {
  departure_brief: '출발 전 여행 날씨',
  daily: '일간 일정',
  daily_brief: '일간 일정',
  weekly: '주간 요약',
  weekly_summary: '주간 요약',
  trip_created: '여행 생성',
  trip_invitation: '동행 초대',
  trip_join: '참여 결과',
  trip_join_approved: '참여 승인',
  trip_join_declined: '참여 거절',
  weather: '기상특보',
  weather_alert: '기상특보',
  manual: '일정 보내기',
  test: '연결 테스트',
};
const statuses: Record<string, string> = {
  pending: '대기',
  queued: '대기',
  accepted: '발송 접수',
  sending: '발송 중',
  partial: '일부 처리',
  unknown: '결과 미확인',
  sent: '발송 접수',
  failed: '실패',
  expired: '만료',
  skipped: '건너뜀',
  cancelled: '취소',
};
export function PushHistory() {
  const [page, setPage] = useState<TravelNotificationList>();
  const [cursor, setCursor] = useState<string>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    userApi(apiClient)
      .listTravelNotifications({ cursor })
      .then(
        (result) => {
          if (active)
            setPage((prev) => ({
              ...result,
              items: cursor ? [...(prev?.items ?? []), ...result.items] : result.items,
            }));
        },
        () => {
          if (active) setError(true);
        },
      );
    return () => {
      active = false;
    };
  }, [cursor, retry]);
  return (
    <SettingsSection
      title="앱 알림 내역"
      description="발송 접수는 기기 표시나 열람을 보장하지 않아요."
    >
      <ul className="divide-y divide-hairline">
        {page?.items.map((item) => (
          <li key={item.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
            <div>
              <strong>{kinds[item.kind] ?? item.kind}</strong>
              <time className="block text-muted" dateTime={item.created_at}>
                {sentAt.format(new Date(item.created_at))} KST
              </time>
            </div>
            <span>{statuses[item.status] ?? item.status}</span>
          </li>
        ))}
      </ul>
      {page?.items.length === 0 && <p>아직 알림 내역이 없어요.</p>}
      {error ? (
        <div role="alert">
          내역을 불러오지 못했어요.{' '}
          <button
            className="focus-ring underline"
            onClick={() => {
              setError(false);
              setRetry((n) => n + 1);
            }}
          >
            다시 시도
          </button>
        </div>
      ) : !page || cursor === page.next_cursor ? (
        <p role="status">불러오는 중…</p>
      ) : page.next_cursor ? (
        <button
          className={buttonClassName({ variant: 'secondary' })}
          onClick={() => setCursor(page.next_cursor ?? undefined)}
        >
          더 보기
        </button>
      ) : null}
    </SettingsSection>
  );
}
