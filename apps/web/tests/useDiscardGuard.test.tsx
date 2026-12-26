import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { leaveUnsaved, useDiscardGuard } from '@/components/ui/useDiscardGuard';

function Form({ unsaved, onClose }: { unsaved: boolean; onClose: () => void }) {
  const { requestClose, confirm } = useDiscardGuard(unsaved, onClose);
  return (
    <>
      <button type="button" onClick={requestClose}>
        취소
      </button>
      {confirm}
    </>
  );
}

/** 링크를 누르고 이동이 막혔는지 돌려준다. jsdom이 이동하지 않게 마지막에 멈춘다. */
function press(name: string) {
  let blocked = true;
  const onClick = (event: Event) => {
    blocked = event.defaultPrevented;
    event.preventDefault();
  };
  window.addEventListener('click', onClick);
  fireEvent.click(screen.getByText(name));
  window.removeEventListener('click', onClick);
  return blocked;
}

const reload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('쓰던 내용 지키기', () => {
  it('바꾼 것이 없으면 묻지 않는다', () => {
    const onClose = vi.fn();
    render(
      <>
        <a href="/other">여행 목록</a>
        <Form unsaved={false} onClose={onClose} />
      </>,
    );
    expect(press('여행 목록')).toBe(false);
    expect(reload()).toBe(false);
    const proceed = vi.fn();
    leaveUnsaved(proceed);
    expect(proceed).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('취소'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('discard-confirm')).toBeNull();
  });

  it('다른 화면으로 가는 링크는 버린다고 한 뒤에만 연다', () => {
    const onClose = vi.fn();
    const visited = vi.fn();
    render(
      <>
        <a
          href="/other"
          onClick={(event) => {
            event.preventDefault();
            visited();
          }}
        >
          여행 목록
        </a>
        <Form unsaved onClose={onClose} />
      </>,
    );
    expect(press('여행 목록')).toBe(true);
    fireEvent.click(screen.getByText('계속 쓰기'));
    expect(visited).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(reload()).toBe(true);

    press('여행 목록');
    fireEvent.click(screen.getByText('버리기'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(visited).toHaveBeenCalledOnce();
    expect(reload()).toBe(false);
  });

  it('새 탭, 전화, 내려받기, 같은 화면 안의 링크는 막지 않는다', () => {
    render(
      <>
        <a href="/other" target="_blank" rel="noreferrer">
          새 탭
        </a>
        <a href="tel:0212345678">전화</a>
        <a href="/file.zip" download>
          내려받기
        </a>
        <a href="#top">위로</a>
        <Form unsaved onClose={vi.fn()} />
      </>,
    );
    for (const name of ['새 탭', '전화', '내려받기', '위로']) expect(press(name)).toBe(false);
  });

  it('다른 동작은 버린다고 한 뒤에 이어서 실행한다', () => {
    const calls: string[] = [];
    render(<Form unsaved onClose={() => calls.push('닫기')} />);
    act(() => leaveUnsaved(() => calls.push('이동')));
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByText('버리기'));
    expect(calls).toEqual(['닫기', '이동']);
  });
});
