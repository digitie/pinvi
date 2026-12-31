import { useState } from 'react';
import { parseTransportMarkerId } from '@pinvi/domain';
import type { Shelters } from '../lib/mobility';
import type { ExploreState } from './ExplorePlaces';
import type { MobileTransportState } from './TransportLayers';

export type MapSelectionSaved = { searching: boolean; transportId: string | null };

export function useMapSelection(
  transport: MobileTransportState,
  shelters: Shelters,
  places: ExploreState,
  /** 다른 페이지에 다녀오기 전에 열어 둔 카드. */
  saved?: MapSelectionSaved,
) {
  // 선택은 id로 들고 항목은 지금 결과에서 다시 찾는다 — 레이어를 끄거나 결과에서 빠지면 카드도 닫힌다.
  const [selectedTransportId, setSelectedTransportId] = useState<string | null>(
    saved?.transportId ?? null,
  );
  const [searching, setSearching] = useState(saved?.searching ?? false);
  if (searching && !transport.visible) setSearching(false);
  const selectedTransport =
    selectedTransportId != null ? transport.itemForMarker(selectedTransportId) : null;

  // 범위가 바뀌어 새 결과를 기다리는 동안만 선택 ID를 남긴다.
  if (selectedTransportId) {
    const marker = parseTransportMarkerId(selectedTransportId);
    if (
      !marker ||
      !transport.visible ||
      !transport.enabled.has(marker.layer) ||
      (!selectedTransport && !transport.loadingMarkers)
    )
      setSelectedTransportId(null);
  }
  function reset() {
    setSearching(false);
    places.closeFeature();
    shelters.select(null);
    setSelectedTransportId(null);
  }
  function openSearch() {
    reset();
    setSearching(true);
  }
  function press(id: unknown) {
    if (typeof id !== 'string') return;
    setSearching(false);
    shelters.select(id.startsWith('shelters:') ? id : null);
    places.press(id);
    setSelectedTransportId(transport.itemForMarker(id) ? id : null);
  }
  return {
    saved: { searching, transportId: selectedTransportId } satisfies MapSelectionSaved,
    searching,
    selectedTransport,
    reset,
    openSearch,
    press,
    closeSearch: () => setSearching(false),
    closeTransport: () => setSelectedTransportId(null),
    showLocation: !searching && !shelters.detail && !places.feature && !selectedTransport,
  };
}
