import { beforeEach, it, expect, vi } from 'vitest';
import {
  requestInitialPermission,
  syncDevice,
  disconnect,
  subscribe,
} from '../lib/devicePush.android';
const mock = vi.hoisted(() => ({
  prompt: '',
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
  getItemAsync: async (key: string) => (key === 'pinvi.push' ? mock.stored : mock.prompt) || null,
  setItemAsync: async (_: string, value: string) => {
    if (_ === 'pinvi.push') mock.stored = value;
    else mock.prompt = value;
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
  mock.prompt = '';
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

it('prompts once before login and never re-enables a disabled device', async () => {
  mock.permission.mockResolvedValueOnce({
    granted: false,
    canAskAgain: true,
    status: 'denied',
  });
  mock.request.mockResolvedValueOnce({ granted: true });
  await Promise.all([requestInitialPermission(), requestInitialPermission()]);
  expect(mock.create).toHaveBeenCalledBefore(mock.request);
  expect(mock.put).not.toHaveBeenCalled();
  expect((await syncDevice('a')).enabled).toBe(true);
  await syncDevice('a', { enable: false });
  await requestInitialPermission();
  expect((await syncDevice('a')).enabled).toBe(false);
  expect(mock.request).toHaveBeenCalledOnce();
  expect(mock.put).toHaveBeenCalledOnce();
});
it('retries initial registration after a transient token failure without prompting again', async () => {
  mock.permission.mockResolvedValueOnce({ granted: false, canAskAgain: true });
  mock.request.mockResolvedValueOnce({ granted: true });
  mock.token.mockRejectedValueOnce(new Error('offline'));
  await requestInitialPermission();
  await expect(syncDevice('a')).rejects.toThrow('offline');
  expect(mock.put).not.toHaveBeenCalled();

  await requestInitialPermission();
  expect((await syncDevice('a')).enabled).toBe(true);
  expect(mock.request).toHaveBeenCalledOnce();
  expect(mock.put).toHaveBeenCalledWith('install', { token: 'fake-token', preview: false });
  expect(mock.prompt).toBe('done');
});
it('does not repeat a declined permission or register without consent', async () => {
  mock.permission.mockResolvedValue({ granted: false, canAskAgain: true, status: 'undetermined' });
  mock.request.mockResolvedValueOnce({ granted: false });
  await requestInitialPermission();
  await requestInitialPermission();
  expect(mock.request).toHaveBeenCalledOnce();
  expect((await syncDevice('a')).enabled).toBe(false);
  expect(mock.put).not.toHaveBeenCalled();
});
it.each([
  { granted: true, canAskAgain: true },
  { granted: false, canAskAgain: false },
])('skips the system prompt when granted or blocked (%o)', async (permission) => {
  mock.permission.mockResolvedValue(permission);
  await requestInitialPermission();
  expect(mock.request).not.toHaveBeenCalled();
  expect(mock.put).not.toHaveBeenCalled();
});

it('keeps registration active after the test rate limit and distinguishes delivery errors', async () => {
  await syncDevice('a', { enable: true });
  mock.test.mockRejectedValueOnce(Object.assign(new Error(), { status: 429 }));
  const result = await syncDevice('a', { test: true });
  expect(result.enabled).toBe(true);
  expect(result.message).toContain('1분');
  expect(result.testAfter).toBeGreaterThan(Date.now());
  mock.test.mockRejectedValueOnce(new Error('offline'));
  expect((await syncDevice('a', { test: true })).message).toContain('기기는 등록');
});
