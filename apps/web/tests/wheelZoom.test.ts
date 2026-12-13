import { EventEmitter } from 'node:events';
import type { Page } from '@playwright/test';
import { afterEach, expect, it, vi } from 'vitest';
import { wheelZoom } from '../e2e-live/helpers/search';

vi.mock('@playwright/test', () => ({ test: {}, expect: {} }));
vi.mock('../e2e-live/helpers/live', () => ({ isMobile: vi.fn(), shot: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
});

function request(value: string, failed = false) {
  return {
    method: () => 'GET',
    url: () => 'https://example.org/features/in-bounds',
    response: async () => value,
    failure: () => (failed ? { errorText: 'failed' } : null),
  };
}

function setup(gesture: (events: EventEmitter) => void) {
  vi.useFakeTimers();
  const events = new EventEmitter();
  const canvas = { boundingBox: () => ({ x: 0, y: 0, width: 200, height: 100 }) };
  const page = Object.assign(events, {
    locator: () => ({ first: () => canvas }),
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
  expect(await wheelZoom(page, 1)).toBe('last');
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
    const last = request('last', true);
    events.emit('request', last);
    events.emit('requestfailed', last);
  });
  await expect(wheelZoom(page, 1)).rejects.toThrow('final in-bounds request failed');
  expect(await wheelZoom(setup(vi.fn()), 1)).toBeNull();
});
