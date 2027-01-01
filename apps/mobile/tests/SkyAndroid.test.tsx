import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { magneticDeclination, SKY_COLORS } from '@pinvi/domain';
import SkyPage from '../app/(app)/sky';
import { useHeading } from '../lib/heading';
import { skyHref } from '../lib/sky';
import { closeApp, openApp, shown, tap } from './backHarness';
import { dragMap } from './fakeMap';

const device = vi.hoisted(() => ({
  consents: vi.fn(async () => [] as object[]),
  put: vi.fn(),
  ask: vi.fn(),
  listen: vi.fn(),
}));
vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter);
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('../lib/facingSensor', async () => import('../lib/facingSensor.android'));
vi.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    addListener: (...args: unknown[]) => {
      device.listen(...args);
      return { remove: () => undefined };
    },
  }),
}));
vi.mock('expo-location', () => ({
  getForegroundPermissionsAsync: async () => ({ granted: false }),
  requestForegroundPermissionsAsync: device.ask,
}));
vi.mock('../lib/pickDay', () => ({ pickDay: null }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ status: 'authenticated', user: { user_id: 'me' } }),
}));
vi.mock('../lib/api', () => ({
  api: { user: { getConsents: device.consents, putConsents: device.put } },
  apiClient: {
    request: async () => ({ api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 }),
  },
}));
afterEach(closeApp);

it('Android의 해·달 화면은 동의와 권한을 묻지 않고 켜서 장소에 그린다', async () => {
  const place = { lat: 37.6904, lon: 129.0337, name: '정동진' };
  openApp({ index: () => <p>홈</p>, sky: SkyPage }, [
    '/',
    skyHref({ ...place, date: '2027-01-16' }),
  ]);
  const ring = await screen.findByTestId('sky-ring');
  await dragMap([place.lon, place.lat], 14);
  await tap('보는 방향');
  await waitFor(() => expect(device.listen).toHaveBeenCalledWith('onHold', expect.any(Function)));
  expect(screen.getByRole('switch', { name: '보는 방향' }).getAttribute('aria-checked')).toBe(
    'true',
  );
  // 동쪽을 보며 세운 기기
  await act(async () =>
    device.listen.mock.lastCall![1]({
      matrix: [0, 0, -1, -1, 0, 0, 0, 1, 0],
      turned: 0,
      accuracy: 3,
    }),
  );
  // 위치를 몰라도 그 장소의 편각으로 진북을 구한다.
  const north = 90 + magneticDeclination(place.lat, place.lon, new Date());
  await waitFor(() => expect(useHeading.getState().angle).toBe(Math.round(north)));
  expect(shown('이 장소에 섰을 때 기준입니다.')).toBe(true);
  expect(ring.querySelectorAll(`[fill="${SKY_COLORS.heading}"]`)).toHaveLength(1);
  expect(shown('위치정보 이용 동의')).toBe(false);
  expect(device.ask).not.toHaveBeenCalled();
  expect(device.put).not.toHaveBeenCalled();
});
