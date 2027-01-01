import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PlaceSearchResult } from '@pinvi/schemas';

// 통합 검색은 geoApi(apiClient).searchPlaces로 나간다 — 그 한 지점만 스텁한다.
const searchPlaces = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return { ...actual, geoApi: () => ({ searchPlaces }) };
});

import { MapSearchBox } from '@/components/map/MapSearchBox';

function makeResult(over: Partial<PlaceSearchResult>): PlaceSearchResult {
  return {
    source: 'feature',
    name: '테스트',
    coord: { lon: 129.1, lat: 35.1 },
    feature_id: null,
    poi_id: null,
    trip_id: null,
    trip_title: null,
    external_id: null,
    address: null,
    road_address: null,
    category: null,
    category_label: null,
    marker_color: null,
    marker_icon: null,
    provider_url: null,
    phone: null,
    ...over,
  };
}

beforeEach(() => {
  searchPlaces.mockReset();
});

describe('MapSearchBox', () => {
  it('화면이 준비되기 전에 적은 검색어도 한 번 검색한다', async () => {
    searchPlaces.mockResolvedValue({ results: [], degraded_sources: [] });
    const box = <MapSearchBox onSelect={vi.fn()} />;
    const container = document.createElement('div');
    container.innerHTML = renderToString(box);
    document.body.appendChild(container);
    container.querySelector('input')!.value = '하회마을';
    render(box, { container, hydrate: true });
    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(1));
    expect(searchPlaces.mock.calls[0]![0]).toMatchObject({ q: '하회마을' });
    expect(screen.getByLabelText('장소·주소 검색')).toHaveValue('하회마을');
  });

  it('getBias가 주는 지역 bbox를 검색 시점에 함께 보낸다(2026-11-02 결정)', async () => {
    searchPlaces.mockResolvedValue({ results: [], degraded_sources: [] });
    let bias: string | null = '128.2,36.3,129.1,37.4';
    render(<MapSearchBox onSelect={vi.fn()} getBias={() => bias} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '하회마을' } });
    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(1));
    expect(searchPlaces.mock.calls[0]![0]).toEqual({
      q: '하회마을',
      limit: 8,
      bbox: '128.2,36.3,129.1,37.4',
    });

    bias = null;
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '도산서원' } });
    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(2));
    expect(searchPlaces.mock.calls[1]![0]).toEqual({ q: '도산서원', limit: 8, bbox: null });
  });

  it('저장한 주유소가 유가 자료에 오래 없으면 결과에 운영 여부 확인 필요를 보인다', async () => {
    searchPlaces.mockResolvedValue({
      results: [
        makeResult({ source: 'my_poi', name: '문닫은 주유소', operation_unconfirmed: true }),
        makeResult({ source: 'my_poi', name: '영업 주유소', operation_unconfirmed: false }),
      ],
      degraded_sources: [],
    });
    render(<MapSearchBox onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '주유소' } });
    const rows = await screen.findAllByTestId('map-search-result-my_poi');
    expect(rows[0]).toHaveTextContent('운영 여부 확인 필요');
    expect(rows[1]).not.toHaveTextContent('운영 여부 확인 필요');
  });

  it.each([
    [[], '검색 결과가 없습니다.'],
    // 키가 없는 kakao·naver는 늘 실린다.
    [['kakao', 'naver'], '검색 결과가 없습니다.'],
    [['addresses'], '일부 검색이 응답하지 않아 결과를 확인하지 못했습니다.'],
    [['features', 'kakao'], '일부 검색이 응답하지 않아 결과를 확인하지 못했습니다.'],
  ])('결과가 없을 때 답하지 못한 출처 %j에 맞게 안내한다', async (degraded_sources, message) => {
    searchPlaces.mockResolvedValue({ results: [], degraded_sources });
    render(<MapSearchBox onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '세종대로 110' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('feature 결과의 둘째 줄은 카테고리 코드가 아니라 이름이다(2026-11-02 prod e2e)', async () => {
    searchPlaces.mockResolvedValue({
      results: [
        makeResult({
          source: 'feature',
          name: '하회마을',
          feature_id: 'f-restaurant',
          category: '02010100',
          category_label: '한식',
        }),
        makeResult({
          source: 'feature',
          name: '도산서원',
          feature_id: 'f-unknown',
          category: '99010100',
          category_label: null,
        }),
        makeResult({
          source: 'kakao',
          name: '하회마을 카페',
          external_id: 'k1',
          category: '음식점 > 카페',
        }),
      ],
      degraded_sources: [],
    });
    render(<MapSearchBox onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '하회마을' } });

    const rows = await screen.findAllByTestId('map-search-result-feature');
    expect(rows[0]).toHaveTextContent('한식');
    expect(rows[0]).not.toHaveTextContent('02010100');
    // 이름을 모르는 코드는 숫자로 보이지 않고 비운다.
    expect(rows[1]).not.toHaveTextContent('99010100');
    // 외부 provider의 category는 이미 사람이 읽는 이름이다.
    expect(screen.getByTestId('map-search-result-kakao')).toHaveTextContent('음식점 > 카페');
  });

  it('2자 이상 입력 시 디바운스 후 검색하고 source별 배지/주소로 렌더한다', async () => {
    searchPlaces.mockResolvedValue({
      results: [
        makeResult({
          source: 'feature',
          name: '광안리',
          feature_id: 'f1',
          road_address: '부산 수영구',
        }),
        makeResult({
          source: 'kakao',
          name: '광안리 카페',
          external_id: 'k1',
          address: '부산 수영구 광안동',
          provider_url: 'https://place.map.kakao.com/k1',
        }),
        makeResult({ source: 'naver', name: '광안리 횟집', external_id: 'n1' }),
      ],
      degraded_sources: [],
    });
    render(<MapSearchBox onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '광안리' } });

    expect(await screen.findByTestId('map-search-result-feature')).toHaveTextContent('광안리');
    // kakao/naver는 약관상 가시적 attribution이 필요(ADR-054 M19).
    expect(screen.getByText('카카오')).toBeInTheDocument();
    expect(screen.getByText('네이버 검색')).toBeInTheDocument();
    expect(screen.getByText('부산 수영구')).toBeInTheDocument();
    // §5.2(HARD): provider_url이 있는 kakao/naver 행은 back-link를 표시한다.
    const backLink = screen.getByTestId('map-search-backlink-kakao');
    expect(backLink).toHaveAttribute('href', 'https://place.map.kakao.com/k1');
    expect(backLink).toHaveAttribute('target', '_blank');
    expect(backLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(searchPlaces).toHaveBeenCalledWith(
      { q: '광안리', limit: 8, bbox: null },
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('결과 클릭 시 onSelect에 PlaceSearchResult 전체를 넘기고 목록을 닫는다', async () => {
    const picked = makeResult({
      source: 'kakao',
      name: '카페',
      external_id: 'k1',
      provider_url: 'https://map.kakao.com/x',
    });
    searchPlaces.mockResolvedValue({ results: [picked], degraded_sources: [] });
    const onSelect = vi.fn();
    render(<MapSearchBox onSelect={onSelect} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '카페' } });

    fireEvent.click(await screen.findByTestId('map-search-result-kakao'));
    expect(onSelect).toHaveBeenCalledWith(picked, expect.any(Function));
    expect(screen.queryByTestId('map-search-result-kakao')).not.toBeInTheDocument();
  });

  it('2자 미만이면 검색하지 않는다', async () => {
    render(<MapSearchBox onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: 'a' } });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(searchPlaces).not.toHaveBeenCalled();
  });
});

it('검색어가 바뀌면 debounce 전에 이전 결과를 선택할 수 없다', async () => {
  searchPlaces.mockResolvedValueOnce({
    results: [makeResult({ name: '서울 이전 결과' })],
    degraded_sources: [],
  });
  render(<MapSearchBox onSelect={vi.fn()} />);
  const input = screen.getByLabelText('장소·주소 검색');
  fireEvent.change(input, { target: { value: '서울' } });
  expect(await screen.findByTestId('map-search-result-feature')).toHaveTextContent(
    '서울 이전 결과',
  );
  fireEvent.change(input, { target: { value: '부산' } });
  expect(screen.queryByTestId('map-search-result-feature')).not.toBeInTheDocument();
});

it('취소를 무시한 이전 검색 응답도 새 debounce 구간에 다시 표시하지 않는다', async () => {
  let resolve!: (value: unknown) => void;
  searchPlaces.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  render(<MapSearchBox onSelect={vi.fn()} />);
  const input = screen.getByLabelText('장소·주소 검색');
  fireEvent.change(input, { target: { value: '서울' } });
  await waitFor(() => expect(searchPlaces).toHaveBeenCalledOnce());
  const oldSignal = searchPlaces.mock.calls[0]![1].signal as AbortSignal;
  fireEvent.change(input, { target: { value: '부산' } });
  expect(oldSignal.aborted).toBe(true);
  await act(async () =>
    resolve({ results: [makeResult({ name: '서울 늦은 결과' })], degraded_sources: [] }),
  );
  expect(screen.queryByTestId('map-search-result-feature')).not.toBeInTheDocument();
});

it('좌표 없는 feature는 상세 선택을 유지하고 실행 경로 없는 행은 비활성화한다', async () => {
  const detail = makeResult({
    name: '좌표 없는 실제 feature',
    feature_id: 'feature:null',
    coord: null,
  });
  const inert = makeResult({
    name: '위치 없는 외부 행',
    source: 'kakao',
    feature_id: null,
    coord: null,
  });
  searchPlaces.mockResolvedValue({ results: [detail, inert], degraded_sources: [] });
  const onSelect = vi.fn();
  render(<MapSearchBox onSelect={onSelect} allowFeatureDetail />);
  fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '검색' } });
  const feature = await screen.findByTestId('map-search-result-feature');
  expect(feature).toHaveTextContent('상세 보기');
  expect(feature).toBeEnabled();
  expect(screen.getByTestId('map-search-result-kakao')).toBeDisabled();
  fireEvent.click(feature);
  expect(onSelect).toHaveBeenCalledWith(detail, expect.any(Function));
});

it('상세 동작 없는 여행 검색은 좌표 없는 feature를 비활성화하고 정상 위치 선택은 유지한다', async () => {
  const missing = makeResult({ feature_id: 'feature:null', name: '위치 없는 장소', coord: null });
  const point = makeResult({ feature_id: 'feature:point', name: '위치 있는 장소' });
  searchPlaces.mockResolvedValue({ results: [missing, point], degraded_sources: [] });
  const onSelect = vi.fn();
  render(<MapSearchBox onSelect={onSelect} />);
  fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '장소' } });
  const rows = await screen.findAllByTestId('map-search-result-feature');
  expect(rows[0]).toBeDisabled();
  expect(rows[0]).toHaveTextContent('위치 정보 없음');
  expect(rows[0]).not.toHaveTextContent('상세 보기');
  fireEvent.click(rows[0]!);
  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.getByLabelText('장소·주소 검색')).toHaveValue('장소');
  fireEvent.click(rows[1]!);
  expect(onSelect).toHaveBeenCalledWith(point, expect.any(Function));
});

// 탐색 지도 둥근 검색창(2026-11-29) — 검색 landmark, 오른쪽 보조 액션 자리에 검색어 지우기.
describe('MapSearchBox floating', () => {
  it('검색 영역 landmark이고, 검색어가 있으면 지우기 버튼이 입력을 비우고 포커스를 돌려준다', () => {
    render(<MapSearchBox onSelect={vi.fn()} variant="floating" />);
    const input = screen.getByRole('textbox', { name: '장소·주소 검색' });
    expect(screen.getByRole('search', { name: '지도 검색' })).toContainElement(input);
    expect(screen.queryByRole('button', { name: '검색어 지우기' })).toBeNull();

    fireEvent.change(input, { target: { value: '설' } });
    const clear = screen.getByRole('button', { name: '검색어 지우기' });
    fireEvent.click(clear);
    const cleared = screen.getByRole('textbox', { name: '장소·주소 검색' });
    expect(cleared).toHaveValue('');
    expect(cleared).toHaveFocus();
    expect(screen.queryByRole('button', { name: '검색어 지우기' })).toBeNull();
  });

  it('기본(card) 검색 줄은 그대로다 — landmark·지우기 버튼이 없다(여행 지도)', () => {
    render(<MapSearchBox onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '설' } });
    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.queryByRole('button', { name: '검색어 지우기' })).toBeNull();
  });
});

it('조합 중에는 제출하지 않고 확정 후 Enter는 예약 요청까지 한 번만 보낸다', async () => {
  vi.useFakeTimers();
  try {
    searchPlaces.mockResolvedValue({ results: [], degraded_sources: [] });
    render(<MapSearchBox onSelect={vi.fn()} variant="floating" />);
    const input = screen.getByRole('textbox');
    const form = screen.getByRole('search');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '서울' } });
    fireEvent.submit(form);
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(searchPlaces).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    fireEvent.submit(form);
    expect(searchPlaces).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(searchPlaces).toHaveBeenCalledOnce();
    fireEvent.change(input, { target: { value: '제주' } });
    await act(() => vi.advanceTimersByTimeAsync(250));
    fireEvent.change(input, { target: { value: '대전' } });
    fireEvent.change(input, { target: { value: '제주' } });
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(searchPlaces).toHaveBeenCalledTimes(3);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '부산' } });
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    fireEvent.compositionEnd(input);
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(searchPlaces).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
