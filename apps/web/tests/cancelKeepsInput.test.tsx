import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { NoticePlan } from '@pinvi/schemas';
import type { ReactElement } from 'react';
import { FeatureRequestDialog } from '@/components/map/FeatureRequestDialog';
import { NoticePlanCopyDialog } from '@/components/notice-plans/NoticePlanCopyDialog';
import { TripDayControls } from '@/components/trips/TripDayControls';
import { TripManualPoiDialog } from '@/components/trips/TripManualPoiDialog';

// 주소·여행 목록 조회는 이 시험과 상관없다.
vi.mock('@/lib/api', () => ({ apiClient: { request: () => new Promise(() => {}) } }));

const coord = { lon: 127, lat: 37.5 };
const plan = { title: '추천 여행', starts_on: null, ends_on: null } as NoticePlan;
const day = { day_index: 1, title: '첫날', date: null };

const dialogs: [name: string, field: string, element: (onClose: () => void) => ReactElement][] = [
  ['장소 제안', '이름', (onClose) => <FeatureRequestDialog coord={coord} onClose={onClose} />],
  [
    '장소 직접 추가',
    '이름',
    (onClose) => (
      <TripManualPoiDialog coord={coord} dayLabel="1일차" onClose={onClose} onCreate={vi.fn()} />
    ),
  ],
  [
    '추천 여행 복사',
    '여행 제목',
    (onClose) => <NoticePlanCopyDialog plan={plan} onClose={onClose} />,
  ],
  [
    '일자 설정',
    '이름',
    () => (
      <TripDayControls selectedDay={day} onAdd={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} />
    ),
  ],
];

it.each(dialogs)('%s: 취소는 쓰던 내용이 있을 때만 버릴지 묻는다', (_name, field, element) => {
  const onClose = vi.fn();
  const cancel = () => fireEvent.click(screen.getByRole('button', { name: '취소' }));
  // 일자 설정은 버튼으로 연다. 나머지는 부모가 닫으므로 다시 그린다.
  const open = () => {
    const view = render(element(onClose));
    const button = screen.queryByRole('button', { name: '1일차 설정' });
    if (button) fireEvent.click(button);
    return view;
  };
  // 확인 창이 뜨면 뒤의 창은 접근성 트리에서 가려지므로 역할이 아니라 입력 칸으로 본다.
  const closed = () => onClose.mock.calls.length > 0 || screen.queryByLabelText(field) === null;

  const first = open();
  cancel();
  expect(screen.queryByTestId('discard-confirm')).toBeNull();
  expect(closed()).toBe(true);
  first.unmount();
  onClose.mockClear();

  open();
  fireEvent.change(screen.getByLabelText(field), { target: { value: '쓰던 이름' } });
  cancel();
  expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();
  expect(closed()).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '버리기' }));
  expect(closed()).toBe(true);
});
