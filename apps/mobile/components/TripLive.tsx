import { useState, useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  TripRealtimeClient,
  queryKeys,
  tripRealtimeInvalidationKeys,
  type TripRealtimeStatus,
} from '@pinvi/api-client';
import type { TripView } from '@pinvi/schemas';
import { companionDisplayName } from '@pinvi/domain';
import { notifyPlaceAiChanged } from '@pinvi/hooks';
import { refreshSession } from '../lib/api';
import { Button, Muted } from './ui';

const labels: Record<TripRealtimeStatus, string> = {
  idle: '실시간 연결 준비 중',
  connecting: '실시간 연결 중',
  open: '실시간 연결됨',
  closed: '실시간 연결 종료',
  error: '실시간 연결 실패',
  'refreshing-auth': '로그인 확인 중',
  reconnecting: '실시간 재연결 중',
  'permission-denied': '여행 접근 권한을 확인하세요.',
  'connection-limited': '동시 접속 제한',
  'rate-limited': '요청이 많아 잠시 후 다시 연결합니다.',
};

type Props = {
  tripId: string;
  userId: string;
  day: number | null;
  members: TripView['companions'];
};
export function TripLive(props: Props) {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return focused && active ? (
    <LiveConnection key={JSON.stringify([props.tripId, props.userId])} {...props} />
  ) : null;
}

function LiveConnection({ tripId, userId, day, members }: Props) {
  const client = useQueryClient();
  const socket = useRef<TripRealtimeClient | null>(null);
  const currentDay = useRef(day);
  const [status, setStatus] = useState<TripRealtimeStatus>('idle');
  const [attempt, setAttempt] = useState(0);
  const [peers, setPeers] = useState(new Map<string, number | null>());
  useEffect(() => {
    currentDay.current = day;
    socket.current?.setViewingDay(day);
  }, [day]);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
        void client.invalidateQueries({ queryKey: queryKeys.trips.comments(tripId) });
        void client.invalidateQueries({ queryKey: ['trips', 'list'] });
      }, 250);
    };
    async function connect() {
      const [{ mobileConfig }, { getAccessToken }] = await Promise.all([
        import('../lib/config'),
        import('../lib/tokens'),
      ]);
      if (stopped) return;
      let token = await getAccessToken();
      if (stopped) return;
      if (!token) {
        setStatus('error');
        return;
      }
      const connection = new TripRealtimeClient({
        apiBaseUrl: mobileConfig.apiBaseUrl,
        tripId,
        get token() {
          return token;
        },
        onAuthRefresh: async () => {
          if (stopped || !(await refreshSession()) || stopped) return false;
          token = await getAccessToken();
          return !stopped && !!token;
        },
        onStatus: (next) => {
          if (stopped) return;
          setStatus(next);
          if (next !== 'open') setPeers(new Map());
          if (next === 'open' || next === 'permission-denied') reload();
          if (next === 'open') notifyPlaceAiChanged(tripId);
        },
        onEvent: (event) => {
          if (stopped || (event.trip_id && event.trip_id !== tripId)) return;
          if (event.type === 'place_ai.changed') {
            if (event.trip_id !== tripId) return;
            reload();
            notifyPlaceAiChanged(tripId);
          } else if (event.type === 'presence.update') {
            const id = event.payload?.user_id;
            if (typeof id !== 'string' || id === userId) return;
            const viewing = event.payload?.viewing_day;
            setPeers((prev) => {
              const next = new Map(prev);
              if (event.payload?.is_online === true)
                next.set(id, typeof viewing === 'number' ? viewing : null);
              else next.delete(id);
              return next;
            });
          } else if (event.type === 'comment.created' || event.type === 'comment.deleted') {
            void client.invalidateQueries({ queryKey: queryKeys.trips.comments(tripId) });
          } else if (tripRealtimeInvalidationKeys(event, tripId).length) reload();
        },
      });
      socket.current = connection;
      connection.connect();
      connection.setViewingDay(currentDay.current);
    }
    void connect().catch(() => {
      if (!stopped) setStatus('error');
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.current?.disconnect();
      socket.current = null;
    };
  }, [tripId, userId, client, attempt]);
  return (
    <View className="gap-2">
      <View
        accessibilityLiveRegion="polite"
        className="gap-1 rounded-pv-control bg-surface-soft p-3"
      >
        <Muted>{labels[status]}</Muted>
        {status === 'reconnecting' && <Muted>다시 연결되면 변경 사항을 불러와요.</Muted>}
      </View>
      {Array.from(peers, ([id, viewing]) => {
        const member = members.find((m) => m.user_id === id);
        return (
          <Muted key={id}>
            {member ? companionDisplayName(member) : '여행 소유자'} ·{' '}
            {viewing === null ? '일정 보는 중' : viewing + '일차 보는 중'}
          </Muted>
        );
      })}
      {(status === 'error' || status === 'closed' || status === 'permission-denied') && (
        <Button
          variant="secondary"
          label="다시 연결"
          onPress={() => {
            setStatus('connecting');
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </View>
  );
}
