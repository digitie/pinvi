'use client';
import { useState } from 'react';
import { TravelPreferences } from '@/components/trips/TravelPreferences';
import { PushItinerary } from '@/components/trips/PushItinerary';
import { PushHistory } from '@/components/trips/PushHistory';
import Link from 'next/link';

export default function NotificationsPage() {
  const [revision, setRevision] = useState(0);
  return (
    <div className="space-y-7 text-ink">
      <header>
        <h1 className="text-2xl font-bold">앱 푸시 알림</h1>
        <p className="mt-2 text-sm text-muted">
          Android 앱에서 ‘이 휴대폰으로 받기’를 허용한 내 기기로만 보내요.{' '}
          <Link className="focus-ring underline" href="/settings/telegram">
            Telegram 알림 설정
          </Link>
        </p>
      </header>
      <TravelPreferences channel="push" />
      <PushItinerary onSent={() => setRevision((r) => r + 1)} />
      <PushHistory key={revision} />
    </div>
  );
}
