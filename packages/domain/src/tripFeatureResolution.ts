import type { FeatureSummary, TripViewPoi } from '@pinvi/schemas';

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

/**
 * 일정에 담긴 장소의 번호. 저장된 번호와 같은 곳을 가리키는 다른 번호를 함께 담아, 지도가 같은 곳을
 * 다른 번호로 보여 줘도 이미 담은 곳으로 안다.
 */
export function plannedFeatureIds(
  days: readonly { pois: readonly Pick<TripViewPoi, 'feature_id' | 'same_feature_ids'>[] }[],
): Set<string> {
  return new Set(
    days.flatMap((day) =>
      day.pois.flatMap((poi) =>
        poi.feature_id ? [poi.feature_id, ...(poi.same_feature_ids ?? [])] : [],
      ),
    ),
  );
}

/** 지도 표시가 이미 담은 곳인가. 표시가 대신하는 다른 번호로 담았어도 같은 곳이다. */
export function isPlannedFeature(
  planned: ReadonlySet<string> | undefined,
  feature: Pick<FeatureSummary, 'feature_id' | 'same_feature_ids'>,
): boolean {
  if (!planned) return false;
  return [feature.feature_id, ...(feature.same_feature_ids ?? [])].some((id) => planned.has(id));
}
