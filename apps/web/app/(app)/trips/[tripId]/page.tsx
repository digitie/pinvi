'use client';

import { Suspense } from 'react';
import { parseEmailInvite } from '@/lib/joinReturn';
import { JoinInvite } from '@/components/trips/JoinInvite';
import { useParams, useSearchParams } from 'next/navigation';
import { TripDetail } from '@/components/trips/TripDetail';

export default function TripDetailPage() {
  return (
    <Suspense fallback={<p role="status">여행을 확인하는 중…</p>}>
      <TripEntry />
    </Suspense>
  );
}

function TripEntry() {
  const params = useParams<{ tripId: string }>();
  const invite = parseEmailInvite(useSearchParams().getAll('invite'));
  if (invite) return <JoinInvite tripId={params.tripId} source={invite} />;
  return <TripDetail tripId={params.tripId} />;
}
