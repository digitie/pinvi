import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ landslideNotice: vi.fn() }));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  featureApi: () => api,
}));

import { LandslideNotice } from '@/components/map/LandslideNotice';
import { ApiError } from '@pinvi/api-client';
import { LandslideNoticeResponseSchema, type FeatureDetailCard } from '@pinvi/schemas';

const NOW = Date.parse('2026-07-18T14:32:00+09:00');
const AS_OF = '2026-07-18T05:20:00Z'; // 14:20 KST
const WARNING = {
  kind: '경보',
  level: 'warning',
  issuer: '경기도 가평군',
  issued_at: '2026-07-18T09:10:00+09:00',
};
const ADVISORY = { ...WARNING, kind: '주의보', level: 'advisory' };
const OTHER = { ...ADVISORY, issuer: '경기도 포천시' };

const card = (available?: boolean, id = 'trail') =>
  ({ kind: 'route', feature_id: id, landslide_notice_available: available }) as FeatureDetailCard;
const answer = (status: string, notices: object[] = [], as_of: string | null = AS_OF) => ({
  status,
  as_of,
  notices,
});

/** 응답을 받은 뒤의 화면. */
async function show(value: object | Error) {
  if (value instanceof Error) api.landslideNotice.mockRejectedValue(value);
  else api.landslideNotice.mockResolvedValue(value);
  const view = render(<LandslideNotice card={card(true)} />);
  await act(async () => {});
  return view;
}
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  api.landslideNotice.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('LandslideNotice', () => {
  it('서버가 대상이라고 하지 않으면 부르지 않는다', async () => {
    const { container, rerender } = render(<LandslideNotice card={null} />);
    rerender(<LandslideNotice card={card()} />);
    rerender(<LandslideNotice card={card(false)} />);
    await act(async () => {});
    expect(api.landslideNotice).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('끝까지 읽었고 발효 중인 것이 없으면 아무것도 보이지 않는다', async () => {
    const { container } = await show(answer('ok'));
    expect(api.landslideNotice).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it('종류, 발령 기관, 발령 시각, 출처, 받은 시각을 적는다', async () => {
    await show(answer('ok', [WARNING]));
    const box = screen.getByRole('region', { name: '산사태 예보' });
    expect(box).toHaveTextContent(
      '산사태 경보 경기도 가평군 발령7월 18일 09:10 · 산림청 · 14:20 기준',
    );
    expect(box).toHaveClass('bg-error-bg');
    expect(within(box).queryByRole('button')).toBeNull();
  });

  it('주의보와 모르는 종류는 붉은색이 아니고, 어제 받은 자료면 날짜도 적는다', async () => {
    await show(
      answer('ok', [{ ...ADVISORY, kind: '예비경보', level: 'other' }], '2026-07-17T14:20:00Z'),
    );
    const box = screen.getByTestId('landslide-notice');
    expect(box).toHaveClass('bg-warning-bg');
    expect(box).toHaveTextContent('산사태 예비경보');
    expect(box).toHaveTextContent('7월 17일 23:20 기준');
  });

  it('여러 건이면 높은 것만 보이고, 누르면 나머지와 링크가 나온다', async () => {
    await show(answer('ok', [WARNING, ADVISORY, OTHER]));
    expect(screen.getByText('경기도 포천시 발령')).not.toBeVisible();
    const more = screen.getByRole('button', { name: '외 2건' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(screen.getByText('경기도 포천시 발령')).toBeVisible();
    expect(screen.getByRole('link', { name: '산사태정보시스템에서 보기' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/sansatai\.forest\.go\.kr/),
    );
    expect(screen.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
  });

  it.each([
    ['stale', '그 뒤의 발령과 해제는 확인하지 못했습니다.'],
    ['partial', '읽지 못한 발령이 더 있을 수 있습니다.'],
  ])('발효 중인 것이 있고 %s이면 그렇다고 덧붙인다', async (status, note) => {
    await show(answer(status, [WARNING]));
    expect(screen.getByTestId('landslide-notice')).toHaveTextContent(note);
  });

  it.each([
    ['일부를 읽지 못함', answer('partial'), '산사태 예보 일부를 읽지 못했습니다.'],
    ['모름', answer('unknown', [], null), '산사태 정보를 확인하지 못했습니다.'],
    ['서버 오류', new ApiError('X', '오류', 503), '산사태 정보를 확인하지 못했습니다.'],
    ['연결 실패', new TypeError('Failed to fetch'), '산사태 정보를 확인하지 못했습니다.'],
  ])('%s이면 없는 것처럼 보이지 않는다', async (_name, value, text) => {
    await show(value);
    const notice = screen.getByTestId('landslide-unknown');
    expect(notice).toHaveTextContent(text);
    expect(within(notice).getByRole('link')).toHaveTextContent('산사태정보시스템에서 보기');
  });

  it('기능이 꺼졌다는 답이면 조용히 두고 다시 묻지 않는다', async () => {
    const { container } = await show(new ApiError('LANDSLIDE_NOTICE_DISABLED', '꺼짐', 404));
    await wait(30 * MINUTE);
    expect(container).toBeEmptyDOMElement();
    expect(api.landslideNotice).toHaveBeenCalledTimes(1);
  });

  it('열어 둔 동안 5분마다 다시 묻고, 실패하면 보이던 것을 남긴다', async () => {
    await show(answer('ok', [WARNING]));
    api.landslideNotice.mockRejectedValue(new TypeError('Failed to fetch'));
    await wait(5 * MINUTE);
    expect(api.landslideNotice).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('landslide-notice')).toHaveTextContent('그 뒤의 발령과 해제는');

    api.landslideNotice.mockResolvedValue(answer('ok'));
    await wait(MINUTE); // 확인하지 못한 뒤에는 더 빨리 묻는다
    expect(screen.queryByTestId('landslide-notice')).toBeNull();

    api.landslideNotice.mockRejectedValue(new TypeError('Failed to fetch'));
    await wait(5 * MINUTE);
    expect(screen.getByTestId('landslide-unknown')).toBeVisible();
  });

  it('화면이 가려져 있으면 다시 보일 때 묻는다', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await show(answer('ok'));
    await wait(20 * MINUTE);
    expect(api.landslideNotice).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(api.landslideNotice).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
  });

  it('다른 장소로 바뀌면 앞 장소의 발령을 보이지 않는다', async () => {
    const { rerender } = await show(answer('ok', [WARNING]));
    api.landslideNotice.mockReturnValue(new Promise(() => {}));
    rerender(<LandslideNotice card={card(true, 'other')} />);
    expect(screen.queryByTestId('landslide-notice')).toBeNull();
  });

  it('어긋난 발령이 섞인 응답은 통째로 오류다', () => {
    const mixed = answer('ok', [WARNING, { kind: '경보' }]);
    expect(LandslideNoticeResponseSchema.safeParse(mixed).success).toBe(false);
    expect(LandslideNoticeResponseSchema.parse(answer('새 상태')).status).toBe('unknown');
  });
});
