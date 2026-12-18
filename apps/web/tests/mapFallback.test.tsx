import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MapFallback, MapLoadingSkeleton } from '@/components/map/vworldPrimitives';

// 지도 실패·로딩 판은 공용 `@kor-travel/ui/map-engine`의 `MapStatusOverlay`·`mapStatusFallback`이다.
// 원인별 문구(키 없음·WebGL 미지원·시작 실패)를 고정하고, 원본 오류 문자열·키 이름을 그리지 않는지 본다.
vi.mock('next/dynamic', () => ({ default: () => () => null }));

describe('MapFallback', () => {
  it('WebGL 미지원 → 그래픽 가속 안내, 다시 시도 없음', () => {
    render(<MapFallback state={{ code: 'webgl-unsupported', error: new Error('no webgl'), retryable: false, retry: vi.fn() }} />);
    const box = screen.getByTestId('vworld-map-fallback');
    expect(box).toHaveAttribute('data-fallback-reason', 'webgl-unsupported');
    expect(box).toHaveTextContent('이 브라우저에서는 지도를 표시할 수 없습니다');
    expect(box).not.toHaveTextContent('no webgl');
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
  });

  it('시작 실패 + retry → 다시 시도 버튼이 엔진 retry를 부른다', () => {
    const retry = vi.fn();
    render(
      <MapFallback state={{ code: 'map-init-error', error: new Error('boom'), retryable: true, retry }} />,
    );
    const box = screen.getByTestId('vworld-map-fallback');
    expect(box).toHaveAttribute('data-fallback-reason', 'map-init-error');
    expect(box).toHaveTextContent('지도를 시작하지 못했습니다');
    expect(box).not.toHaveTextContent('boom');
    screen.getByRole('button', { name: '다시 시도' }).click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('키 없음 → 키 안내, 환경 변수 이름은 보이지 않는다', () => {
    render(<MapFallback state={{ code: 'missing-api-key', retryable: false, retry: vi.fn() }} />);
    const box = screen.getByTestId('vworld-map-fallback');
    expect(box).toHaveAttribute('data-fallback-reason', 'missing-api-key');
    expect(box).toHaveTextContent('지도 키가 설정되지 않았습니다');
    expect(box).not.toHaveTextContent('NEXT_PUBLIC_VWORLD_API_KEY');
    expect(box.querySelector('[data-slot="map-status-overlay"]')).toHaveAttribute('data-code', 'missing-api-key');
  });
});

describe('MapLoadingSkeleton', () => {
  it('공용 로딩 판(status)을 그린다', () => {
    render(<MapLoadingSkeleton />);
    const box = screen.getByTestId('vworld-map-loading');
    expect(box.querySelector('[data-slot="map-status-overlay"]')).toHaveAttribute('data-state', 'loading');
    expect(screen.getByRole('status')).toHaveTextContent('지도를 불러오는 중');
  });
});
