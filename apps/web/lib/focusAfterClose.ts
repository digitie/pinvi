import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { markerShift } from '@/lib/mapFitPadding';

/** 지도가 돌아가기를 기다리는 한도(ms). */
const MOVING_MS = 2_000;
/** 팝업이 다시 그려지기를 기다리는 시간(ms). */
const POPUP_MS = 150;

/**
 * 팝업이나 상세를 닫은 뒤 초점을 잇는다. 돌아온 팝업의 상세 단추, 없으면 그 장소의 표식(`marker`는 `data-interaction-id`),
 * 그것도 없으면 지도다. 닫은 단추가 사라져 초점이 갈 곳을 잃었을 때만 옮기고, 사용자가 그 사이 다른 것을 누르면 그만둔다.
 */
export function focusAfterClose(map: MapLibreMap | null, marker?: string | null) {
  if (!map) return;
  const from = document.activeElement;
  const start = performance.now();
  let settled = 0;
  const step = () => {
    const now = performance.now();
    const active = document.activeElement;
    const lost = !active || active === document.body;
    // 지도 부품은 팝업을 그리며 첫 단추(닫기)에 초점을 준다. 사용자가 고른 초점이 아니다.
    const reopened = active !== from && !!active?.closest('.maplibregl-popup');
    if (!lost && !reopened && active !== from) return;
    const late = now - start > MOVING_MS;
    if (reopened || (lost && (!map.isMoving() || late))) {
      settled ||= now;
      const button = map
        .getContainer()
        .querySelector<HTMLElement>('.maplibregl-popup [data-testid$="-detail-open"]');
      if (button) return button.focus({ preventScroll: true });
      if (now - settled > POPUP_MS) {
        return (shownMarker(map, marker) ?? map.getCanvas()).focus({ preventScroll: true });
      }
    } else if (late) return;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** 가리지 않고 보이는 표식. 가린 표식은 초점을 주면 지도가 따라 움직이므로 쓰지 않는다. */
function shownMarker(map: MapLibreMap, id: string | null | undefined) {
  const container = map.getContainer();
  const marker =
    id && container.querySelector<HTMLElement>(`[data-interaction-id="${CSS.escape(id)}"]`);
  if (!marker) return null;
  const { dx, dy } = markerShift(container, marker);
  const rect = marker.getBoundingClientRect();
  const surface = container.getBoundingClientRect();
  const inside =
    rect.top >= surface.top && rect.left >= surface.left && rect.right <= surface.right;
  return !dx && !dy && inside ? marker : null;
}
