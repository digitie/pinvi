import * as N from 'expo-notifications';
import * as Store from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';
import { api, getSessionRevision } from './api';

const channels = {
  trip_brief: '여행 일정·예보',
  trip_alert: '기상특보',
  trip_updates: '여행 소식',
};
const key = 'pinvi.push';
type Device = { owner: string; id: string; preview: boolean; enabled: boolean };
const save = (device: Device) => Store.setItemAsync(key, JSON.stringify(device));
async function read(): Promise<Device | null> {
  const raw = await Store.getItemAsync(key);
  return raw ? JSON.parse(raw) : null;
}
N.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Serialize rotation, preference changes and revocation across session changes.
let tail = Promise.resolve();
function queue<T>(work: (check: () => void) => Promise<T>) {
  const rev = getSessionRevision();
  const check = () => {
    if (rev !== getSessionRevision()) throw new Error('세션 변경');
  };
  const task = tail.then(() => {
    check();
    return work(check);
  });
  tail = task.then(
    () => {},
    () => {},
  );
  return task;
}
async function revoke(device: Device, check: () => void) {
  check();
  await save({ ...device, enabled: false, preview: false });
  check();
  await api.user.deletePushInstallation(device.id);
  check();
  await Store.deleteItemAsync(key);
}
export async function disconnect(owner: string) {
  await queue(async (check) => {
    const device = await read();
    if (device?.owner === owner) await revoke(device, check);
  }).catch(() => {});
}
type Change = { enable?: boolean; preview?: boolean; token?: string; test?: boolean };
type Status = { testAfter?: number; enabled: boolean; preview: boolean; message: string };
const off = (message = ''): Status => ({ enabled: false, preview: false, message });
async function ensureChannels() {
  const blocked: string[] = [];
  await Promise.all(
    Object.entries(channels).map(async ([id, name]) => {
      const channel =
        (await N.getNotificationChannelAsync(id)) ??
        (await N.setNotificationChannelAsync(id, {
          name,
          importance: id === 'trip_alert' ? N.AndroidImportance.HIGH : N.AndroidImportance.DEFAULT,
          lockscreenVisibility: N.AndroidNotificationVisibility.PRIVATE,
        }));
      if (channel?.importance === N.AndroidImportance.NONE) blocked.push(name);
    }),
  );
  return blocked;
}

// Permission belongs to the installation. Registration belongs to one signed-in account.
const promptKey = 'pinvi.notifications.prompt.v1';
let starting: Promise<void> | undefined;
export function requestInitialPermission() {
  return (starting ??= (async () => {
    if (await Store.getItemAsync(promptKey)) return;
    const permission = await N.getPermissionsAsync();
    if (permission.granted || !permission.canAskAgain) {
      await Store.setItemAsync(promptKey, 'done');
      return;
    }
    await ensureChannels();
    await Store.setItemAsync(promptKey, 'done');
    const result = await N.requestPermissionsAsync();
    if (result.granted) await Store.setItemAsync(promptKey, 'accepted');
  })().finally(() => {
    starting = undefined;
  }));
}

export function syncDevice(owner: string, change: Change = {}): Promise<Status> {
  return queue(async (check) => {
    if (starting) await starting;
    let device = await read();
    const accepted = (await Store.getItemAsync(promptKey)) === 'accepted';
    const firstGrant = accepted && !device && change.enable === undefined;
    if ((accepted && device) || change.enable !== undefined) {
      check();
      await Store.setItemAsync(promptKey, 'done');
    }
    check();
    if (device?.owner !== owner) device = null;
    if (device && (!device.enabled || change.enable === false)) {
      await revoke(device, check);
      device = null;
    }
    if (!device && !firstGrant && !change.enable) return off();
    const blocked = await ensureChannels();
    let permission = await N.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain && change.enable)
      permission = await N.requestPermissionsAsync();
    check();
    if (!permission.granted || blocked.length === 3) {
      if (firstGrant) await Store.setItemAsync(promptKey, 'done');
      if (device) await revoke(device, check);
      return off(
        permission.granted
          ? '모든 알림 채널이 차단됐어요.'
          : permission.canAskAgain
            ? '알림 권한을 허용해 주세요.'
            : '시스템 설정에서 알림을 허용해 주세요.',
      );
    }
    const token = change.token ?? (await N.getDevicePushTokenAsync()).data;
    if (typeof token !== 'string' || !token) throw new Error('등록 불가');
    const next = {
      id: device?.id ?? randomUUID(),
      owner,
      enabled: true,
      preview: change.preview ?? device?.preview ?? false,
    };
    check();
    await save(next);
    check();
    // Keep the initial grant retryable until the installation is persisted.
    if (firstGrant) {
      await Store.setItemAsync(promptKey, 'done');
      check();
    }
    await api.user.putPushInstallation(next.id, { token, preview: next.preview });
    check();
    if (change.test) {
      try {
        await api.user.testPushInstallation(next.id);
      } catch (error) {
        check();
        if (error instanceof Error && 'status' in error && error.status === 429) {
          return {
            enabled: true,
            preview: next.preview,
            message: '최근에 테스트를 보냈어요. 1분 후 다시 시도해 주세요.',
            testAfter: Date.now() + 60000,
          };
        }
        return {
          enabled: true,
          preview: next.preview,
          message: '기기는 등록됐지만 테스트 발송을 확인하지 못했어요.',
        };
      }
    }
    return {
      enabled: true,
      ...(change.test ? { testAfter: Date.now() + 60000 } : {}),
      preview: next.preview,
      message: blocked.length
        ? '차단된 채널 · ' + blocked.join(', ')
        : change.test
          ? '테스트를 요청했어요.'
          : '',
    };
  });
}
export function subscribe(
  refresh: (token?: string) => void,
  tap: (data: Record<string, unknown>) => void,
) {
  const receive = (response: N.NotificationResponse) => {
    if (response.actionIdentifier === N.DEFAULT_ACTION_IDENTIFIER)
      tap(response.notification.request.content.data ?? {});
    N.clearLastNotificationResponse();
  };
  const response = N.addNotificationResponseReceivedListener(receive);
  const last = N.getLastNotificationResponse();
  if (last) receive(last);
  const token = N.addPushTokenListener((t) => {
    if (t.type === 'android' && typeof t.data === 'string') refresh(t.data);
  });
  const state = AppState.addEventListener('change', (s) => {
    if (s === 'active') refresh();
  });
  const timer = setInterval(() => refresh(), 86400000);
  return () => {
    response.remove();
    token.remove();
    state.remove();
    clearInterval(timer);
  };
}
