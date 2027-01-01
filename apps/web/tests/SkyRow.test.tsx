import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SkyProvider, SkyRow } from '@/components/sky/SkyContext';
import { TripDayInfoButton } from '@/components/trips/TripInfoPopovers';
import type { ComponentProps } from 'react';

const PLACE = { name: '정동진', lat: 37.6904, lon: 129.0337, date: '2027-01-16' };

it('서버가 적는 시각과 같은 일출·일몰을 보인다', () => {
  render(
    <SkyProvider>
      <SkyRow place={PLACE} note="정동진 기준" testId="row" />
    </SkyProvider>,
  );
  expect(screen.getByTestId('row').textContent).toBe(
    '일출 07:38일몰 17:29정동진 기준해·달 방향',
  );
});

it('해·달 화면이 없는 곳에서는 누르는 줄을 두지 않고 지금의 글자를 보인다', () => {
  const day = {
    day_index: 1,
    date: PLACE.date,
    effective_date: PLACE.date,
    out_of_range: false,
    holidays: [],
    rise_set: {
      status: 'success',
      sunrise_at: '2027-01-16T07:38:00+09:00',
      sunset_at: '2027-01-16T17:29:00+09:00',
    },
    rise_set_reference: '정동진',
  } as unknown as ComponentProps<typeof TripDayInfoButton>['day'];
  render(
    <TripDayInfoButton
      dayLabel="1일차"
      day={day}
      weather={null}
      weatherCards={{}}
      date={PLACE.date}
      sky={PLACE}
    />,
  );
  screen.getByTestId('trip-day-info').click();
  return screen.findByTestId('trip-day-rise-set').then((line) => {
    expect(line.tagName).toBe('DIV');
    expect(line.textContent).toContain('정동진 기준');
  });
});
