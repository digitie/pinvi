import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TripWeatherCard } from '@pinvi/schemas';
import { TripDayWeatherChip } from '@/components/trips/TripDayWeatherChip';
import { dayForecastFor } from '@/lib/weatherDay';

const metric = (key: string, value: number, unit: string | null, date = '2026-07-30') => ({
  metric_key: key,
  metric_name: null,
  forecast_style: 'short',
  provider: 'python-kma-api',
  valid_at: `${date}T15:00:00+09:00`,
  value_number: value,
  unit,
});

function cards(isStale = false): Record<string, TripWeatherCard> {
  return {
    'card-1': {
      asof: '2026-07-30T00:00:00+09:00',
      latest_at: '2026-07-30T11:00:00+09:00',
      is_stale: isStale,
      source_styles: ['short'],
      metrics: [
        metric('TMP', 9, 'deg_c'),
        metric('TMN', 5, 'deg_c'),
        metric('TMX', 13, 'deg_c'),
        metric('SKY', 4, 'code'),
        metric('POP', 30, '%'),
        { ...metric('REH', 78, '%'), provider: 'openweathermap' },
        metric('TMX', 20, 'deg_c', '2026-07-31'),
      ],
    },
  };
}

describe('dayForecastFor', () => {
  it('그 날짜(KST)의 기상청 최고/최저·대표 상태·최대 강수확률을 고른다(다른 날짜와 섞지 않는다)', () => {
    expect(dayForecastFor(cards()['card-1'], '2026-07-30')).toEqual({
      date: '2026-07-30',
      max: 13,
      min: 5,
      popMax: 30,
      condition: 'overcast',
    });
    expect(dayForecastFor(cards()['card-1'], '2026-08-02')).toBeNull();
    expect(dayForecastFor(null, '2026-07-30')).toBeNull();
  });
});

describe('TripDayWeatherChip — 날짜 옆 날씨', () => {
  it('아이콘 + 최고/최저를 보이고, 누르면 그 날짜의 예보 요약 팝업이 열린다', async () => {
    const user = userEvent.setup();
    render(
      <TripDayWeatherChip
        dayLabel="1일차"
        weather={{ state: 'found', card_key: 'card-1' }}
        weatherCards={cards(true)}
        date="2026-07-30"
      />,
    );
    const chip = screen.getByTestId('trip-day-weather-chip');
    expect(chip).toHaveTextContent('13°/5°');
    expect(chip).toHaveAccessibleName(
      '1일차 날씨: 흐림, 최고 13도, 최저 5도, 강수확률 30% — 예보 자세히',
    );
    expect(chip).toHaveAttribute('title', '1일차 날씨 예보');
    expect(chip).toHaveAttribute('aria-expanded', 'false');

    await user.click(chip);
    const popover = screen.getByRole('dialog', { name: '1일차 날씨 예보' });
    expect(chip).toHaveAttribute('aria-expanded', 'true');
    const summary = within(popover).getByTestId('trip-weather-summary');
    expect(summary).toHaveTextContent('최저 5°C');
    expect(summary).toHaveTextContent('최고 13°C');
    expect(summary).toHaveTextContent('강수확률 30%');
    // 출처는 본문에 늘어놓지 않는다 — 출처 아이콘 팝업에만 있다.
    expect(summary).not.toHaveTextContent('OpenWeatherMap');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '1일차 날씨 예보' })).toBeNull();
  });

  it('키보드로 열면 초점이 팝업 안 첫 컨트롤로 들어간다', async () => {
    const user = userEvent.setup();
    render(
      <TripDayWeatherChip
        dayLabel="2일차"
        weather={{ state: 'found', card_key: 'card-1' }}
        weatherCards={cards()}
        date="2026-07-30"
      />,
    );
    await user.tab();
    expect(screen.getByTestId('trip-day-weather-chip')).toHaveFocus();
    await user.keyboard('{Enter}');
    const popover = screen.getByRole('dialog', { name: '2일차 날씨 예보' });
    expect(popover).toContainElement(document.activeElement as HTMLElement);
    // 첫 컨트롤 = 예보 그룹의 출처 아이콘.
    expect(document.activeElement).toHaveAccessibleName('예보 출처·갱신 정보');
  });

  it('선택한 일자(interactive=false)는 팝업 없이 표시만 한다 — 아래 "날짜 날씨"와 중복하지 않는다', () => {
    render(
      <TripDayWeatherChip
        dayLabel="1일차"
        weather={{ state: 'found', card_key: 'card-1' }}
        weatherCards={cards()}
        date="2026-07-30"
        interactive={false}
      />,
    );
    const chip = screen.getByTestId('trip-day-weather-chip');
    expect(chip.tagName).toBe('SPAN');
    expect(chip).toHaveAttribute('data-interactive', 'false');
    expect(screen.getByRole('img', { name: /^1일차 날씨: 흐림, 최고 13도/ })).toBe(chip);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('그 날짜 예보가 없거나 날씨가 없으면 아무것도 그리지 않는다', () => {
    const { container, rerender } = render(
      <TripDayWeatherChip
        dayLabel="2일차"
        weather={{ state: 'found', card_key: 'card-1' }}
        weatherCards={cards()}
        date="2026-08-05"
      />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <TripDayWeatherChip
        dayLabel="2일차"
        weather={{ state: 'no_data' }}
        weatherCards={cards()}
        date="2026-07-30"
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
