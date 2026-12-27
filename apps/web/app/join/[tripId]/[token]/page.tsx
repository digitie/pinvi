'use client';

import { JoinInvite } from '@/components/trips/JoinInvite';
import { useParams } from 'next/navigation';

export default function JoinPage() {
  const { tripId, token } = useParams<{ tripId: string; token: string }>();
  return <JoinInvite tripId={tripId} source={{ kind: 'link', value: token }} />;
}
