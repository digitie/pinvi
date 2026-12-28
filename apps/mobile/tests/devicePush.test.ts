import { beforeEach, it, expect, vi } from 'vitest';
import { syncDevice, disconnect, subscribe } from '../lib/devicePush.android';
const mock = vi.hoisted(() => ({
  stored: '',
  put: vi.fn(),
  del: vi.fn(),
  test: vi.fn(),
  permission: vi.fn(),
  request: vi.fn(),
  create: vi.fn(),
  token: vi.fn(),
  rotate: vi.fn(),
  clear: vi.fn(),
  last: vi.fn(),
  revision: 0,
}));
vi.mock('../lib/api', () => ({
  api: {
    user: {
      putPushInstallation: mock.put,
      deletePushInstallation: mock.del,
      testPushInstallation: mock.test,
    },
  },
  getSessionRevision: () => mock.revision,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'install' }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => mock.stored || null,
  setItemAsync: async (_: string, value: string) => {
    mock.stored = value;
  },
  deleteItemAsync: async () => {
    mock.stored = '';
  },
}));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  AndroidImportance: { HIGH: 6, DEFAULT: 5, NONE: 2 },
  AndroidNotificationVisibility: { PRIVATE: 2 },
  getNotificationChannelAsync: vi.fn(),
  setNotificationChannelAsync: mock.create,
  getPermissionsAsync: mock.permission,
  requestPermissionsAsync: mock.request,
  getDevicePushTokenAsync: mock.token,
  addNotificationResponseReceivedListener: () => ({ remove: vi.fn() }),
  addPushTokenListener: mock.rotate,
  getLastNotificationResponse: mock.last,
  clearLastNotificationResponse: mock.clear,
  DEFAULT_ACTION_IDENTIFIER: 'default',
}));
beforeEach(() => {
  vi.clearAllMocks();
  mock.stored = '';
  mock.permission.mockResolvedValue({ granted: true });
  mock.token.mockResolvedValue({ data: 'fake-token' });
});
it('requires opt-in and creates channels before the permission prompt', async () => {
  await syncDevice('a');
  expect(mock.permission).not.toHaveBeenCalled();
  mock.permission.mockResolvedValueOnce({ granted: false, canAskAgain: true });
  mock.request.mockResolvedValueOnce({ granted: false, canAskAgain: false });
  expect((await syncDevice('a', { enable: true })).message).toContain('시스템');
  expect(mock.create.mock.calls.map((c) => c[0])).toEqual([
    'trip_brief',
    'trip_alert',
    'trip_updates',
  ]);
  expect(mock.create).toHaveBeenCalledBefore(mock.request);
  expect(mock.token).not.toHaveBeenCalled();
  expect(mock.put).not.toHaveBeenCalled();
});
it('registers a native token, handles rotation directly and never adopts a different owner', async () => {
  await syncDevice('a', { enable: true });
  expect(mock.put).toHaveBeenCalledWith('install', { token: 'fake-token', preview: false });
  expect(mock.stored).not.toContain('fake-token');
  const refresh = vi.fn();
  const tap = vi.fn();
  mock.rotate.mockReturnValue({ remove: vi.fn() });
  mock.last.mockReturnValue({
    actionIdentifier: 'default',
    notification: { request: { content: { data: { v: '1' } } } },
  });
  const stop = subscribe(refresh, tap);
  mock.rotate.mock.calls[0]![0]({ type: 'android', data: 'rotated' });
  stop();
  expect(tap).toHaveBeenCalledWith({ v: '1' });
  expect(mock.clear).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledWith('rotated');
  await syncDevice('a', { token: 'rotated' });
  expect(mock.token).toHaveBeenCalledOnce();
  expect(mock.put).toHaveBeenLastCalledWith('install', { token: 'rotated', preview: false });
  await syncDevice('b');
  expect(mock.put).toHaveBeenCalledTimes(2);
  await syncDevice('a', { test: true });
  expect(mock.test).toHaveBeenCalledWith('install');
});
it('retries offline logout revocation without registering again', async () => {
  await syncDevice('a', { enable: true });
  mock.del.mockRejectedValueOnce(new Error('offline'));
  await disconnect('a');
  expect(JSON.parse(mock.stored).enabled).toBe(false);
  await syncDevice('a');
  expect(mock.del).toHaveBeenCalledTimes(2);
  expect(mock.put).toHaveBeenCalledOnce();
  expect(mock.stored).toBe('');
});
it('does not register an old session after a delayed native token read', async () => {
  mock.token.mockImplementationOnce(async () => {
    mock.revision++;
    return { data: 'old' };
  });
  await expect(syncDevice('a', { enable: true })).rejects.toThrow();
  expect(mock.put).not.toHaveBeenCalled();
});
