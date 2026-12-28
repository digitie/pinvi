import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRootNavigationState, useRouter, type Href } from 'expo-router';
import { useAuth } from '../lib/auth';
import { api, getSessionRevision } from '../lib/api';
import { requestInitialPermission, subscribe, syncDevice } from '../lib/devicePush';
import { parseTap } from '../lib/travelAlerts';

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
  const ready = useRootNavigationState()?.key;
  const client = useQueryClient();
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (ready) void requestInitialPermission().catch(() => {});
  }, [ready]);
  useEffect(() => {
    if (!owner || !ready) return;
    let active = true;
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
      if (!tap || seen.current.has(tap.event_id)) return;
      seen.current.add(tap.event_id);
      void destination(tap)
        .catch(() => '/trips' as const)
        .then((path) => {
          if (active && rev === getSessionRevision()) router.push(path);
        });
    });
    return () => {
      active = false;
      stop();
    };
  }, [owner, ready, client, router]);
  return null;
}
