import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Forecast } from '../components/PlaceExtras';
vi.mock('../lib/mapApps', () => ({ openMapLink: vi.fn() }));
vi.mock('../lib/theme', () => ({ usePalette: () => ({ dark: true }) }));
vi.mock('@pinvi/domain', async (load) => ({
  ...(await load<typeof import('@pinvi/domain')>()),
  hourlyForecast: () => [{ at: 1234567, condition: 'clear', night: true, temp: 1, pop: 0 }],
  dailyForecast: () => [{ date: '2026-12-28', condition: 'cloudy', min: 1, max: 8, popMax: 10 }],
}));
it('어두운 화면의 시간 예보에는 밤 아이콘, 날짜별 예보에는 밝은 구름을 표시한다', () => {
  render(<Forecast card={null} />);
  expect(
    screen
      .getByTestId('hourly-weather')
      .querySelector('[data-lucide]')
      ?.getAttribute('data-lucide'),
  ).toBe('Moon');
  const icon = screen.getByTestId('daily-weather').querySelector('[data-lucide]');
  expect(icon?.getAttribute('data-lucide')).toBe('Cloud');
  expect(icon?.getAttribute('data-color')).toBe('#d4deed');
});
