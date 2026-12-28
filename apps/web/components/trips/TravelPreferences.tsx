'use client';

import { useState, useEffect } from 'react';
import { userApi } from '@pinvi/api-client';
import type {
  TravelNotificationPreferences,
  TravelNotificationPreferencesPatch,
} from '@pinvi/schemas';
import { apiClient } from '@/lib/api';
import { SettingsSection } from '@/components/app/SettingsSurface';
import { buttonClassName } from '@/components/ui/button-styles';

const choices = {
  daily: '일간 일정 브리프',
  weekly: '주간 여행 요약',
  weather: '여행 중 기상특보',
  trip_created: '여행 생성',
  trip_invitation: '동행 초대',
  trip_join: '참여 요청 결과',
};
const keys = Object.keys(choices) as (keyof typeof choices)[];
const days = [7, 2, 1];

export function TravelPreferences({ channel }: { channel: 'push' | 'telegram' }) {
  const [data, setData] = useState<TravelNotificationPreferences>();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    userApi(apiClient)
      .getTravelNotificationPreferences()
      .then(
        (value) => {
          if (active) setData(value);
        },
        () => {
          if (active) setMessage('알림 설정을 불러오지 못했어요.');
        },
      )
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function save(patch: TravelNotificationPreferencesPatch) {
    setBusy(true);
    setMessage('');
    try {
      setData(await userApi(apiClient).patchTravelNotificationPreferences(patch));
      setMessage('저장했어요.');
    } catch {
      setMessage('저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  const selected = data?.[channel].departure_days ?? [];
  const updateDays = (departure_days: number[]) => save({ [channel]: { departure_days } });
  return (
    <SettingsSection
      title="출발 전 여행 날씨"
      description={
        channel === 'telegram'
          ? '여행에 연결한 대화방으로 첫날 예보를 보내요. 대화방의 모든 참여자가 볼 수 있어요.'
          : '출발일이 정해진 내 여행의 첫날 예보를 보내요.'
      }
    >
      {data ? (
        <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
          <legend className="sr-only">{channel === 'push' ? '앱' : 'Telegram'} 출발 알림</legend>
          <div className="flex flex-wrap items-center gap-x-5">
            {days.map((day) => (
              <label key={day} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={selected.includes(day)}
                  onChange={() =>
                    updateDays(
                      days.filter((d) =>
                        d === day ? !selected.includes(d) : selected.includes(d),
                      ),
                    )
                  }
                />
                {day}일 전
              </label>
            ))}
            <button
              className={buttonClassName({ variant: 'ghost', size: 'sm' })}
              onClick={() => updateDays(selected.length === 3 ? [] : days)}
            >
              {selected.length === 3 ? '출발 알림 끄기' : '세 날짜 모두 선택'}
            </button>
          </div>
          {channel === 'push' && (
            <>
              <h3 className="border-t border-hairline pt-4 text-base font-bold">
                일정과 여행 소식
              </h3>
              <div className="grid sm:grid-cols-2">
                {keys.map((key) => (
                  <label className="flex min-h-11 items-center gap-2" key={key}>
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={data.push[key]}
                      onChange={() => save({ push: { [key]: !data.push[key] } })}
                    />
                    {choices[key]}
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-4">
                <label>
                  예약 시각 (한국 시간)
                  <input
                    className="block min-h-11 rounded-sm border border-hairline bg-canvas px-3"
                    type="time"
                    key={data.push.send_time}
                    defaultValue={data.push.send_time}
                    onBlur={(e) => {
                      const time = e.currentTarget.value;
                      e.currentTarget.value = data.push.send_time;
                      if (time && time !== data.push.send_time)
                        void save({ push: { send_time: time } });
                    }}
                  />
                </label>
                <label>
                  주간 요약 요일
                  <select
                    className="block min-h-11 rounded-sm border border-hairline bg-canvas px-3"
                    value={data.push.weekday}
                    onChange={(e) => save({ push: { weekday: Number(e.target.value) } })}
                  >
                    {['월', '화', '수', '목', '금', '토', '일'].map((d, i) => (
                      <option key={d} value={i}>
                        {d}요일
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                onClick={() =>
                  save({
                    push: {
                      departure_days: [],
                      daily: false,
                      weekly: false,
                      weather: false,
                      trip_created: false,
                      trip_invitation: false,
                      trip_join: false,
                    },
                  })
                }
              >
                앱 자동 알림 모두 끄기
              </button>
            </>
          )}
        </fieldset>
      ) : null}
      <p role="status" className="text-sm text-muted">
        {busy ? (data ? '저장 중…' : '불러오는 중…') : message}
      </p>
    </SettingsSection>
  );
}
