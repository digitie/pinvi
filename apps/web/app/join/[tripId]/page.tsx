'use client';

import { JoinInvite } from '@/components/trips/JoinInvite';
import { useParams } from 'next/navigation';

export default function JoinResumePage() {
  const { tripId } = useParams<{ tripId: string }>();
  return <JoinInvite tripId={tripId} />;
}
