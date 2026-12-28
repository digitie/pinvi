import { fireEvent, render, screen } from '@testing-library/react';
import { Share } from 'react-native';
import { afterEach, expect, it, vi } from 'vitest';
import { MapActions, MapDetailSheet } from '../components/MapDetailSheet';

afterEach(() => {
  vi.restoreAllMocks();
});

it('장소 주소를 공유하고 시트를 확장해도 길찾기 선택지는 유지된다', () => {
  const share = vi
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  render(
    <MapDetailSheet title="경포대" onClose={vi.fn()}>
      <MapActions
        title="경포대"
        address="강릉시"
        coord={{ lat: 37, lon: 128 }}
        hideContact
        sharePlace
      />
    </MapDetailSheet>,
  );
  fireEvent.click(screen.getByText('공유'));
  expect(share).toHaveBeenCalledWith({ message: '경포대\n강릉시' });
  fireEvent.click(screen.getByText('길찾기'));
  const links = screen.getAllByTestId(/^place-sheet-map-/);
  fireEvent.click(screen.getByLabelText('장소 정보 펼치기'));
  expect(screen.getAllByTestId(/^place-sheet-map-/)).toHaveLength(links.length);
  expect(screen.getByLabelText('닫기').style.minWidth).toBe('48px');
});

it('일반 교통 카드에 장소 공유를 추가하지 않는다', () => {
  render(<MapActions title="역" address="강릉시" hideContact />);
  expect(screen.queryByText('공유')).toBeNull();
});
