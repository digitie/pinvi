import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { usePlacePicker } from '@/components/map/usePlacePicker';

const points = [
  { id: 'a', name: '가게 하나', lngLat: [127, 37] },
  { id: 'b', name: '가게 둘', lngLat: [127, 37] },
];
function Screen() {
  const [current, setCurrent] = useState<string | null>(null);
  const pick = usePlacePicker(
    points,
    (p) => p.name,
    (p) => setCurrent(p.id),
    current,
  );
  return (
    <>
      <button onClick={() => pick.choose(points[0]!)}>표식</button>
      <button onClick={() => pick.closed()}>닫기</button>
      <button onClick={() => setCurrent(null)}>사라짐</button>
      <button onClick={() => setCurrent('c')}>바뀜</button>
      {pick.dialog}
    </>
  );
}
const press = (text: string) => fireEvent.click(screen.getByText(text));
const fromList = () => {
  render(<Screen />);
  press('표식');
  press('가게 둘');
  expect(screen.queryByTestId('same-position-picker')).toBeNull();
};

it('목록에서 고른 장소를 닫으면 목록으로 돌아간다', () => {
  fromList();
  press('닫기');
  expect(screen.getByTestId('same-position-picker')).toBeInTheDocument();
});

it.each(['사라짐', '바뀜'])('닫지 않고 %s: 돌아갈 목록을 남기지 않는다', (how) => {
  fromList();
  press(how);
  press('닫기');
  expect(screen.queryByTestId('same-position-picker')).toBeNull();
});
