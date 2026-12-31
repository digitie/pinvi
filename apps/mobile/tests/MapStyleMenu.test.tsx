import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Appearance, Dimensions, Platform } from 'react-native';
import { mapStyleOptions } from '@pinvi/domain';
import { MapSurface } from '../components/MapSurface';
import { MapUtilities } from '../components/MapUtilities';
import { ProfileMenu } from '../components/ProfileMenu';
import SettingsScreen from '../app/(app)/settings/index';
import type { PlatformVWorldMapProps } from '../components/VWorldMap.types';

vi.mock('expo-application', () => ({ nativeApplicationVersion: null, nativeBuildVersion: null }));
vi.mock('expo-constants', () => ({ default: { expoConfig: null } }));

const save = vi.hoisted(() => vi.fn());
vi.mock('../lib/storage', () => ({ asyncStorageAdapter: { setItem: save } }));
vi.mock('../lib/api', () => ({ api: {} }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useRouter: () => ({}),
}));
vi.mock('../components/VWorldMap', () => ({
  VWorldMapView: ({ mapType, initialCenter, markers }: PlatformVWorldMapProps) => (
    <div
      data-testid="map"
      data-style={mapType}
      data-center={initialCenter?.join()}
      data-selected={markers?.find((m) => m.selected)?.id}
    />
  ),
}));
afterEach(() => {
  vi.restoreAllMocks();
});

function map() {
  return (
    <MapSurface
      apiKey="test"
      mapRef={null}
      initialCenter={[127, 37]}
      initialZoom={12}
      markers={[{ id: 'selected', coordinate: [127, 37], selected: true }]}
    />
  );
}

it('지도 정보 왼쪽 레이어 버튼으로 지도를 바꿔도 지도와 선택 핀은 유지된다', async () => {
  vi.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
  render(
    <>
      {map()}
      <MapUtilities camera={{ center: [127, 37], zoom: 12 }} />
    </>,
  );
  const native = screen.getByTestId('map');
  expect(native.getAttribute('data-style')).toBe('midnight');
  expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
    '지도 종류',
    '지도 정보',
  ]);
  const trigger = screen.getByLabelText('지도 종류');
  fireEvent.click(trigger);
  expect(await screen.findAllByRole('radio')).toHaveLength(mapStyleOptions.length);
  expect(screen.getByRole('radio', { name: '자동' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('radio', { name: '밝은 지도' }));
  expect(screen.getByTestId('map')).toBe(native);
  expect(native.getAttribute('data-style')).toBe('base');
  expect(native.getAttribute('data-center')).toBe('127,37');
  expect(native.getAttribute('data-selected')).toBe('selected');
  await waitFor(() => expect(save).toHaveBeenCalledWith('pinvi.map.style.v1', 'base'));
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByLabelText('지도 종류 닫기'));
  expect(native.getAttribute('data-style')).toBe('base');
});

it('지도 프로필에서 위성 지도를 고르면 메뉴가 닫힌다', async () => {
  render(
    <>
      {map()}
      <ProfileMenu showMapStyle />
    </>,
  );
  fireEvent.click(screen.getByLabelText('프로필 메뉴'));
  fireEvent.click(await screen.findByRole('button', { name: '지도 종류' }));
  fireEvent.click(screen.getByRole('radio', { name: '위성 지도' }));
  expect(screen.getByTestId('map').getAttribute('data-style')).toBe('satellite');
  await waitFor(() => expect(screen.queryByLabelText('메뉴 닫기')).toBeNull());
});

it('설정 화면의 지도 종류는 화면 테마 선택과 독립적이다', () => {
  vi.spyOn(Platform, 'OS', 'get').mockReturnValue('android');
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsScreen />
      {map()}
    </QueryClientProvider>,
  );
  expect(screen.getByText('앱 테마')).toBeTruthy();
  expect(screen.getByText('버전 정보 없음')).toBeTruthy();
  const theme = screen.getByRole('radio', { name: '기기 설정 따름' });
  expect(theme.getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('radio', { name: '회색 지도' }));
  expect(theme.getAttribute('aria-checked')).toBe('true');
  expect(screen.getByTestId('map').getAttribute('data-style')).toBe('gray');
  expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(2);
});

it.each([240, 280, 320, 390])('%idp 화면에서도 축척은 현위치 버튼 공간을 남긴다', (width) => {
  const window = { ...Dimensions.get('window'), width };
  vi.spyOn(Dimensions, 'get').mockReturnValue(window);
  render(<MapUtilities camera={{ center: [127, 37], zoom: 12 }} />);
  for (const btn of screen.getAllByRole('button')) {
    expect(btn.style.width).toBe('48px');
    expect(btn.style.height).toBe('48px');
  }
  const scale = Number.parseFloat(screen.getByTestId('map-scale').style.width);
  expect(scale).toBeGreaterThan(0);
  expect(scale + 2 * 12 + 3 * 48 + 3 * 8).toBeLessThanOrEqual(width);
});

it('지도 정보는 닫힌 채 시작하고 펼친 동안만 축척을 대체한다', () => {
  const suggest = vi.fn();
  render(<MapUtilities camera={{ center: [127, 37], zoom: 12 }} suggest={suggest} />);
  const info = screen.getByLabelText('지도 정보');
  expect(screen.getByTestId('map-scale')).toBeTruthy();
  fireEvent.click(info);
  expect(screen.queryByTestId('map-scale')).toBeNull();
  expect(screen.getByText(/브이월드/)).toBeTruthy();
  fireEvent.click(info);
  expect(screen.getByTestId('map-scale')).toBeTruthy();
  fireEvent.click(info);
  fireEvent.click(screen.getByText('장소 제안'));
  expect(suggest).toHaveBeenCalledOnce();
  expect(screen.getByTestId('map-scale')).toBeTruthy();
});
