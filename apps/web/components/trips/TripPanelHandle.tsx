'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * 데스크톱 여행 패널을 접고 펴는 손잡이. 패널 오른쪽 가장자리 가운데에 붙고, 접으면 지도 왼쪽 끝에 남는다.
 * 보이는 폭은 일정과 장소 상세 사이 틈(32px) 안에 두고, 누르는 폭은 양옆으로 넓혀 48px로 둔다.
 */
export function TripPanelHandle({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const label = collapsed ? '패널 열기' : '패널 접기';
  const Icon = collapsed ? ChevronRight : ChevronLeft;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-controls="trip-detail-panel"
      aria-expanded={!collapsed}
      aria-label={label}
      title={label}
      data-testid="trip-panel-handle"
      className="focus-ring absolute left-0 top-1/2 z-30 flex h-16 w-5 -translate-y-1/2 translate-x-(--trip-panel-end) items-center justify-center rounded-r-md border border-l-0 border-hairline bg-canvas text-ink shadow-overlay transition-[translate] duration-normal ease-pinvi before:absolute before:inset-y-0 before:-left-4 before:-right-3 hover:bg-surface-soft"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}
