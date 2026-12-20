import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { ChipButton, ChipStrip } from '../components/ChipStrip';

// jsdom에는 레이아웃 엔진이 없어 네이티브 측정값과 포인터 이벤트만 직접 전달한다.
type Layout = (event: { nativeEvent: { layout: { x: number; width: number } } }) => void;
type Pointer = (event: {
  nativeEvent: { pointerType: string; pageX: number; buttons: number };
}) => void;
type StripProps = {
  children: ReactNode;
  onLayout: Layout;
  onContentSizeChange: (width: number) => void;
  onScroll: (event: { nativeEvent: { contentOffset: { x: number } } }) => void;
  onPointerDown: Pointer;
  onPointerMove: Pointer;
  onPointerUp: () => void;
};
const mock = vi.hoisted(() => ({
  strip: null as StripProps | null,
  layouts: new Map<string, Layout>(),
}));
vi.mock('react-native', async (original) => ({
  ...(await original<typeof import('react-native')>()),
  ScrollView(props: StripProps) {
    mock.strip = props;
    return <div>{props.children}</div>;
  },
  Pressable(props: {
    children: string;
    accessibilityState: { selected?: boolean };
    onLayout: Layout;
    onPress: () => void;
  }) {
    mock.layouts.set(props.children, props.onLayout);
    return (
      <button aria-selected={props.accessibilityState.selected} onClick={props.onPress}>
        {props.children}
      </button>
    );
  },
}));

function layout(x: number, width: number) {
  return { nativeEvent: { layout: { x, width } } };
}
function scroll(x: number) {
  act(() => mock.strip!.onScroll({ nativeEvent: { contentOffset: { x } } }));
}
function cues() {
  return screen.queryAllByTestId(/^chip-cue-/).map((el) => el.getAttribute('data-testid'));
}

it('지도와 여행 선택을 양쪽에 표시하고 재배치·선택 해제·제거 때 이전 점을 지운다', () => {
  function row(first: boolean, last: boolean) {
    return (
      <ChipStrip>
        <ChipButton aria-selected={first}>지도</ChipButton>
        {last && <ChipButton accessibilityState={{ selected: true }}>여행</ChipButton>}
      </ChipStrip>
    );
  }
  const { rerender } = render(row(true, true));
  expect(screen.getByRole('button', { name: '지도' }).getAttribute('aria-selected')).toBe('true');
  act(() => {
    mock.layouts.get('지도')!(layout(0, 40));
    mock.layouts.get('여행')!(layout(160, 40));
  });
  expect(cues()).toEqual([]);
  act(() => {
    mock.strip!.onContentSizeChange(200);
    mock.strip!.onLayout(layout(0, 100));
  });
  expect(cues()).toEqual(['chip-cue-right']);
  expect(screen.getByLabelText('오른쪽에 선택한 항목이 있습니다')).toBeTruthy();
  scroll(20); // 절반이 보이면 아직 화면 안이다.
  expect(cues()).toEqual(['chip-cue-right']);
  scroll(50);
  expect(cues()).toEqual(['chip-cue-left', 'chip-cue-right']);
  scroll(80);
  expect(cues()).toEqual(['chip-cue-left']);
  scroll(280); // 끝에서 튕겨도 마지막 선택은 보인다.
  expect(cues()).toEqual(['chip-cue-left']);
  act(() => mock.strip!.onLayout(layout(0, 210)));
  expect(cues()).toEqual([]);
  scroll(50);
  act(() => mock.strip!.onLayout(layout(0, 100)));
  rerender(row(false, true));
  expect(cues()).toEqual(['chip-cue-right']);
  act(() => mock.layouts.get('여행')!(layout(90, 60)));
  expect(cues()).toEqual([]);
  rerender(row(true, false));
  expect(cues()).toEqual(['chip-cue-left']);
  rerender(row(false, false));
  expect(cues()).toEqual([]);
});

it('마우스로 끌어 놓을 때 선택을 막고 다음 탭은 전달한다', () => {
  const choose = vi.fn();
  render(
    <ChipStrip>
      <ChipButton onPress={choose}>선택</ChipButton>
    </ChipStrip>,
  );
  const pointer = (pageX: number) => ({ nativeEvent: { pointerType: 'mouse', pageX, buttons: 1 } });
  mock.strip!.onPointerDown(pointer(50));
  mock.strip!.onPointerMove(pointer(20));
  mock.strip!.onPointerUp();
  fireEvent.click(screen.getByText('선택'));
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('선택'));
  expect(choose).toHaveBeenCalledOnce();
});
