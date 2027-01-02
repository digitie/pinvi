import { fireEvent, render, screen } from '@testing-library/react';
import { PanResponder, Text } from 'react-native';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaceSheetFrame } from '../components/PlaceSheetFrame';
import { placeSheetSize } from '../lib/placeSheetSize';

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(expanded = false) {
  const create = vi.spyOn(PanResponder, 'create');
  const onExpand = vi.fn();
  const onClose = vi.fn();
  render(
    <PlaceSheetFrame
      reducedMotion
      name="경포대"
      header={<Text>경포대</Text>}
      expanded={expanded}
      onExpand={onExpand}
      onClose={onClose}
    >
      <Text>내용</Text>
    </PlaceSheetFrame>,
  );
  const pan = create.mock.calls[0]![0];
  const release = (dy: number, vy = 0) =>
    pan.onPanResponderRelease?.(
      {} as never,
      { dy, vy } as Parameters<NonNullable<typeof pan.onPanResponderRelease>>[1],
    );
  return { onExpand, onClose, release };
}

it('손잡이로 확장하고 배경으로 닫는다', () => {
  const { onExpand, onClose } = setup();
  const handle = screen.getByRole('button', { name: '장소 정보 펼치기' });
  expect(handle.style.minHeight).toBe('48px');
  fireEvent.click(handle);
  expect(onExpand).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name: '장소 정보 닫기' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('짧은 움직임을 무시하고 위로 끌면 확장, 아래로 쓸면 닫는다', () => {
  const { onExpand, onClose, release } = setup();
  release(5);
  expect(onExpand).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  release(-80);
  expect(onExpand).toHaveBeenCalledWith(true);
  release(25, 1);
  expect(onClose).toHaveBeenCalledOnce();
});

it('크게 펼친 창은 뒤로 가기와 아래로 쓸기로 먼저 줄이고, 바깥은 바로 닫는다', () => {
  const { onExpand, onClose, release } = setup(true);
  fireEvent.keyUp(document, { key: 'Escape' });
  release(80);
  expect(onExpand.mock.calls).toEqual([[false], [false]]);
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '장소 정보 닫기' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('처음에는 화면의 54%로 열고, 낮은 화면에서도 300은 보이되 다 펼친 높이를 넘지 않는다', () => {
  setup();
  expect(screen.getByTestId('place-sheet').parentElement?.style.height).toBe('456px');
  const insets = { top: 24, bottom: 20 };
  expect(placeSheetSize(844, insets)).toEqual({ full: 780, summary: 476 });
  expect(placeSheetSize(400, insets)).toEqual({ full: 336, summary: 300 });
  expect(placeSheetSize(320, insets)).toEqual({ full: 256, summary: 256 });
});

it('휴대폰의 뒤로 가기는 앞 화면으로 돌아가고 카드를 닫지 않는다', () => {
  const onBack = vi.fn();
  const onClose = vi.fn();
  render(
    <PlaceSheetFrame
      reducedMotion
      name="주차장"
      header={null}
      expanded={false}
      onExpand={vi.fn()}
      onClose={onClose}
      onBack={onBack}
    >
      <Text>내용</Text>
    </PlaceSheetFrame>,
  );
  // 웹의 Modal은 Escape를 뒤로 가기(onRequestClose)로 넘긴다.
  fireEvent.keyUp(document, { key: 'Escape' });
  expect(onBack).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
});
