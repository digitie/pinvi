import { EventEmitter } from 'node:events';
import type { Page } from '@playwright/test';
import { afterEach, expect, it, vi } from 'vitest';
import { wheelZoom } from '../e2e-live/helpers/search';

vi.mock('@playwright/test', () => ({ test: {}, expect: {} }));
vi.mock('../e2e-live/helpers/live', () => ({ isMobile: vi.fn(), shot: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
});

function request(value: string, failure = '', zoom = 12) {
  return {
    method: () => 'GET',
    url: () => `https://example.org/features/in-bounds?zoom=${zoom}`,
    response: async () => ({ value, ok: () => value !== 'http-error' }),
    failure: () => (failure ? { errorText: failure } : null),
  };
}

function setup(gesture: (events: EventEmitter) => void, source = 'network') {
  vi.useFakeTimers();
  const events = new EventEmitter();
  const canvas = { boundingBox: () => ({ x: 0, y: 0, width: 200, height: 100 }) };
  const page = Object.assign(events, {
    locator: () => ({ first: () => canvas }),
    getByTestId: () => ({ waitFor: vi.fn(), isVisible: () => false, getAttribute: () => source }),
    mouse: { move: vi.fn(), wheel: () => gesture(events) },
    waitForTimeout: (ms: number) => vi.advanceTimersByTime(ms),
  });
  return page as unknown as Page;
}

it('응답 순서가 뒤집혀도 마지막 요청을 선택한다', async () => {
  const page = setup((events) => {
    const first = request('first');
    const last = request('last');
    events.emit('request', first);
    events.emit('request', last);
    events.emit('requestfinished', last);
    events.emit('requestfinished', first);
  });
  expect(await wheelZoom(page, 1)).toMatchObject({ value: 'last' });
});

it('이전 요청 완료는 대기 중인 요청을 제거하지 않는다', async () => {
  const page = setup((events) => {
    events.emit('request', request('pending'));
    events.emit('requestfinished', request('unrelated'));
  });
  await expect(wheelZoom(page, 1)).rejects.toThrow('1 pending');
  expect((page as unknown as EventEmitter).eventNames()).toEqual([]);
});

it('최종 요청 실패와 캐시 적중을 구분한다', async () => {
  const page = setup((events) => {
    const last = request('last', 'failed');
    events.emit('request', last);
    events.emit('requestfailed', last);
  });
  await expect(wheelZoom(page, 1)).rejects.toThrow('final in-bounds request failed');
  expect(await wheelZoom(setup(vi.fn()), 1)).toBeNull();
});

it('최종 화면이 캐시에 있으면 취소되거나 완료된 중간 요청을 반환하지 않는다', async () => {
  for (const failure of ['', 'net::ERR_ABORTED']) {
    const page = setup((events) => {
      const intermediate = request('other', failure, failure ? 12 : 11);
      events.emit('request', intermediate);
      events.emit(failure ? 'requestfailed' : 'requestfinished', intermediate);
    }, 'cache');
    expect(await wheelZoom(page, 1)).toBeNull();
  }
});

it('HTTP 오류를 빈 화면으로 간주하지 않는다', async () => {
  const page = setup((events) => {
    const last = request('http-error');
    events.emit('request', last);
    events.emit('requestfinished', last);
  });
  await expect(wheelZoom(page, 1)).rejects.toThrow('unsuccessful');
});
