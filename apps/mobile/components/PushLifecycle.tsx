import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGlobalSearchParams,
  usePathname,
  useRootNavigationState,
  useRouter,
  type Href,
} from 'expo-router';
import { queryKeys } from '@pinvi/api-client';
import { useAuth } from '../lib/auth';
import { api, getSessionRevision } from '../lib/api';
import { requestInitialPermission, subscribe, syncDevice } from '../lib/devicePush';
import { useSeenLink } from '../lib/lastSeen';
import { parseTap } from '../lib/travelAlerts';

/** 이미 연 알림. 화면이 새로 만들어져도 다시 열지 않는다. */
const opened = new Set<string>();

async function destination(tap: NonNullable<ReturnType<typeof parseTap>>): Promise<Href> {
  const { kind, event_id, trip_id, day_index, date } = tap;
  let cursor: string | undefined;
  do {
    const page = await api.user.listTravelNotifications({ cursor, limit: 100 });
    if (page.items.some((item) => item.id === event_id && item.kind === kind)) {
      if (kind.startsWith('weekly')) return '/trips';
      if (!trip_id || kind === 'trip_invitation' || kind === 'trip_join_declined')
        return '/settings/notifications';
      const view = await api.trips.get(trip_id);
      const day = view.days.find((d) => d.day_index === Number(day_index));
      if (day && date && (day.effective_date ?? day.date) === date)
        return ('/trips/' + trip_id + '/weather/' + day_index + '?date=' + date) as Href;
      return ('/trips/' + trip_id) as Href;
    }
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return '/trips';
}

export function PushLifecycle() {
  const { user } = useAuth();
  const owner = user?.user_id;
  const router = useRouter();
  const path = usePathname();
  const params = useGlobalSearchParams<{
    section?: string;
    weatherPath?: string;
    date?: string;
    email?: string;
    dispatched?: string;
  }>();
  const { section } = params;
  useSeenLink(path, params);
  const shown = useRef('');
  useEffect(() => {
    shown.current = section ? path + '?section=' + section : path;
  });
  const ready = useRootNavigationState()?.key;
  const client = useQueryClient();
  useEffect(() => {
    if (ready) void requestInitialPermission().catch(() => {});
  }, [ready]);
  useEffect(() => {
    if (!owner || !ready) return;
    let active = true;
    // 여는 중에 화면이 새로 만들어지면 새 화면이 마저 연다.
    const opening = new Set<string>();
    const rev = getSessionRevision();
    const refresh = (token?: string) => {
      void syncDevice(owner, { token })
        .then((status) => {
          if (active) client.setQueryData(['push-device', owner], status);
        })
        .catch(() => {});
    };
    refresh();
    const stop = subscribe(refresh, (data) => {
      const tap = parseTap(data);
      if (!tap || opened.has(tap.event_id) || opening.has(tap.event_id)) return;
      opening.add(tap.event_id);
      void destination(tap)
        .catch(() => '/trips' as const)
        .then((path) => {
          if (!active || rev !== getSessionRevision()) return;
          opened.add(tap.event_id);
          // 이미 보고 있는 화면이면 또 쌓지 않고 새 내용만 받는다.
          if (String(path).split('?')[0] === shown.current)
            void client.invalidateQueries({ queryKey: queryKeys.trips.all() });
          else router.push(path);
        });
    });
    return () => {
      active = false;
      stop();
    };
  }, [owner, ready, client, router]);
  return null;
}
