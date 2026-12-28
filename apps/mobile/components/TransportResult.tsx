import { useState, useEffect, type ReactNode } from 'react';
import type { InsightState } from '@pinvi/hooks';
import { Button, Muted } from './ui';

function Retry({ seconds, retry }: { seconds: number; retry: () => void }) {
  const [waiting, setWaiting] = useState(seconds > 0);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setWaiting(false), seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return (
    <Button
      variant="secondary"
      disabled={waiting}
      label={waiting ? '잠시 후 다시 시도' : '다시 시도'}
      onPress={retry}
    />
  );
}

export function TransportResult<T>({
  state,
  retry,
  label,
  children,
}: {
  state: InsightState<T> | undefined;
  retry: () => void;
  label: string;
  children: (data: T) => ReactNode;
}) {
  if (!state) return <Muted>{label} 불러오는 중…</Muted>;
  if (state.state === 'disabled') return null;
  if (state.state === 'unavailable') return <Muted>{label} 자료가 없습니다.</Muted>;
  if (state.state === 'error')
    return (
      <>
        <Muted>{label} 정보를 불러오지 못했습니다.</Muted>
        <Retry seconds={state.retryAfter} retry={retry} />
      </>
    );
  return children(state.data);
}
