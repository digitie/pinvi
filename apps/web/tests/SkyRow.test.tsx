import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SkyProvider, SkyRow } from '@/components/sky/SkyContext';
import { SunTimes } from '@/components/sky/SunTimes';

const PLACE = { name: '정동진', lat: 37.6904, lon: 129.0337, date: '2027-01-16' };

it('서버가 적는 시각과 같은 일출·일몰을 보인다', () => {
  render(
    <SkyProvider>
      <SkyRow place={PLACE} note="정동진 기준" testId="row" />
    </SkyProvider>,
  );
  expect(screen.getByTestId('row').textContent).toBe('일출 07:38일몰 17:29정동진 기준해·달 방향');
});

it('해·달 화면이 없는 곳에서는 누르는 줄을 두지 않는다', () => {
  render(<SkyRow place={PLACE} testId="row" />);
  expect(screen.queryByTestId('row')).toBeNull();
});

it('일정의 장소 줄은 그 장소와 날짜의 일출·일몰을 글자로 적는다', () => {
  const { rerender } = render(
    <SunTimes date="2027-01-16" feature={{ coord: { lat: 37.6904, lon: 129.0337 } }} />,
  );
  const line = () => screen.queryByTestId('trip-poi-sun');
  expect(line()).toHaveTextContent('일출 07:38일몰 17:29');
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<SunTimes date="2027-01-16" feature={{ coord: { lat: 34.59, lon: 126.44 } }} />);
  expect(line()).not.toHaveTextContent('일몰 17:29');
  rerender(<SunTimes date={null} feature={{ coord: { lat: 37.6904, lon: 129.0337 } }} />);
  expect(line()).toBeNull();
  rerender(<SunTimes date="2027-01-16" feature={{}} />);
  expect(line()).toBeNull();
});
