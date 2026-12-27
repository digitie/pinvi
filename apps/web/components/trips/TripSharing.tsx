'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TripShareLinks, type TripShareLinksProps } from './TripShareLinks';
import { TripJoinInvites } from './TripJoinInvites';

export function TripSharing(props: TripShareLinksProps) {
  const [inviting, setInviting] = useState(false);
  return (
    <div id="trip-share-section" className="space-y-3">
      <div role="group" aria-label="공유 방식" className="flex flex-wrap gap-2">
        <Button
          variant={inviting ? 'ghost' : 'secondary'}
          aria-pressed={!inviting}
          onClick={() => setInviting(false)}
        >
          일정 공유
        </Button>
        <Button
          variant={inviting ? 'secondary' : 'ghost'}
          aria-pressed={inviting}
          onClick={() => setInviting(true)}
        >
          동행 초대
        </Button>
      </div>
      {inviting ? (
        <TripJoinInvites tripId={props.tripId} onChanged={props.onChanged} />
      ) : (
        <>
          <p className="text-sm text-muted">공유 링크를 열어도 동행으로 등록되지 않습니다.</p>
          <TripShareLinks {...props} />
        </>
      )}
    </div>
  );
}
