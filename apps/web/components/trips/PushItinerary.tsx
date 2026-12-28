'use client';

import { useState } from 'react';
import { tripApi, type TripListPage } from '@pinvi/api-client';
import type { TripNotificationPreview } from '@pinvi/schemas';
import { apiClient } from '@/lib/api';
import { SettingsSection } from '@/components/app/SettingsSurface';
import { buttonClassName } from '@/components/ui/button-styles';

const field = 'block min-h-11 w-full rounded-sm border border-hairline bg-canvas px-3';
export function PushItinerary({ onSent }: { onSent: () => void }) {
  const [page, setPage] = useState<TripListPage>();
  const [trip, setTrip] = useState('');
  const [days, setDays] = useState<number[]>([]);
  const [day, setDay] = useState<number | null>(null);
  const [preview, setPreview] = useState<TripNotificationPreview>();
  const [requestId, setRequestId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function loadTrips() {
    setBusy(true);
    setMessage('');
    try {
      const result = await tripApi(apiClient).listPage({
        scope: 'owned',
        bucket: 'all',
        cursor: page?.cursor ?? undefined,
      });
      setPage({ ...result, items: [...(page?.items ?? []), ...result.items] });
    } catch {
      setMessage('여행을 불러오지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseTrip(id: string) {
    setTrip(id);
    setDays([]);
    setDay(null);
    setPreview(undefined);
    setMessage('');
    if (!id) return;
    setBusy(true);
    try {
      setDays((await tripApi(apiClient).get(id)).days.map((item) => item.day_index));
    } catch {
      setMessage('일정을 불러오지 못했어요. 여행을 다시 선택해 주세요.');
      setTrip('');
    } finally {
      setBusy(false);
    }
  }

  async function prepare() {
    setBusy(true);
    setMessage('');
    setPreview(undefined);
    try {
      const result = await tripApi(apiClient).previewNotification(trip, { day_index: day });
      setRequestId(crypto.randomUUID());
      setPreview(result);
    } catch {
      setMessage('미리보기를 준비하지 못했어요. 여행과 기기 연결을 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!preview?.device_count || busy) return;
    setBusy(true);
    try {
      await tripApi(apiClient).sendNotification(trip, {
        day_index: day,
        fingerprint: preview.fingerprint,
        request_id: requestId,
      });
      setPreview(undefined);
      onSent();
      setMessage('발송을 요청했어요. 앱 알림 내역에서 확인해 주세요.');
    } catch {
      setMessage('발송을 확인하지 못했어요. 내역을 확인하거나 일정이 바뀌었다면 다시 미리 보세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection
      title="내 기기로 일정 보내기"
      description="여행 전체 또는 하루를 선택하고 보낼 내용을 확인하세요."
    >
      <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
        {page?.items.length ? (
          <label className="block">
            내 여행
            <select className={field} value={trip} onChange={(e) => chooseTrip(e.target.value)}>
              <option value="">여행 선택</option>
              {page.items.map((t) => (
                <option key={t.trip_id} value={t.trip_id}>
                  {t.title} · {t.start_date ?? '날짜 미정'}
                </option>
              ))}
            </select>
          </label>
        ) : page ? (
          <p>보낼 여행이 없어요.</p>
        ) : null}
        {(!page || page.has_more) && (
          <button className={buttonClassName({ variant: 'secondary' })} onClick={loadTrips}>
            {page ? '여행 더 보기' : '여행 불러오기'}
          </button>
        )}
        {trip && (
          <>
            <label className="block">
              보낼 일정
              <select
                className={field}
                value={day ?? ''}
                onChange={(e) => {
                  setDay(Number(e.target.value) || null);
                  setPreview(undefined);
                  setMessage('');
                }}
              >
                <option value="">여행 전체</option>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {d}일차
                  </option>
                ))}
              </select>
            </label>
            <button className={buttonClassName({ variant: 'secondary' })} onClick={prepare}>
              일정 미리보기
            </button>
          </>
        )}
        {preview && (
          <div className="space-y-3 rounded-xl bg-surface-soft p-4">
            <h3 className="font-bold">앱 푸시 · 내 기기 {preview.device_count}대</h3>
            <p className="break-words whitespace-pre-wrap">{preview.text}</p>
            {preview.device_count ? (
              <button className={buttonClassName({})} onClick={send}>
                {preview.device_count}대에 보내기
              </button>
            ) : (
              <p>Android 앱에서 알림을 허용해 주세요.</p>
            )}
          </div>
        )}
      </fieldset>
      <p role="status">{busy ? '처리 중…' : message}</p>
    </SettingsSection>
  );
}
