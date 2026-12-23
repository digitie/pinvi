import type { TripViewPoi } from '@pinvi/schemas';

/** 종료된 장소 안내. `closedOn`은 원천에서 사라진 것을 확인한 날(YYYY-MM-DD)이다. */
export function closedPlaceNotice(closedOn: string | undefined): string | null {
  if (!closedOn) return null;
  return `종료된 장소입니다. ${closedOn.replaceAll('-', '.')} 확인. 아래는 마지막으로 받은 정보입니다.`;
}

export function featureResolutionNotice(
  state: TripViewPoi['feature_resolution_state'],
): string | null {
  switch (state) {
    case 'retired':
      return '종료된 장소 정보';
    case 'suppressed':
      return '비공개 장소 정보';
    case 'missing':
      return '장소 정보 사용 불가';
    case 'unverified':
      return '저장된 정보 · 최신 상태 확인 실패';
    case 'found':
    case 'not_linked':
      return null;
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}
