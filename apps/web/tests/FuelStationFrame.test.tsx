import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fuelStationUrl } from '@/lib/fuelStationUrl';
import { FuelStationFrame } from '@/components/map/FuelStationFrame';

it('Fuel 원본에 주유소의 공개 키와 좌표, 유종만 넘긴다', () => {
  const coord = { lon: 127.123, lat: 36.765 };
  const url = fuelStationUrl('https://pinvi.example.com', '128', coord, 'B027');
  expect(url).toBe(
    'https://fuel.example.com/?latitude=36.765&longitude=127.123&product=B027&station=128',
  );
  render(<FuelStationFrame src={url!} name="예시 주유소" />);
  const frame = screen.getByTitle('예시 주유소 Fuel 상세');
  expect(frame).toHaveAttribute('src', url);
  expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
  expect(fuelStationUrl('https://pinvi.example.com', 'A0012468', coord, 'B027')).toBeNull();
  expect(fuelStationUrl('http://localhost', '128', coord, 'B027')).toBeNull();
});
