import {
  fuelBrand,
  fuelMarkerPriceLines,
  fuelMarkerPriceSpeech,
  fuelStationPriceRows,
  resolveMarkerStyle,
  transportLayerLabel,
  type FuelBrand,
} from '@pinvi/domain';
import type { FuelStationItem } from '@pinvi/schemas';

export const FUEL_CHIP_WIDTH = 66;
export interface FuelPin {
  brand: FuelBrand | null;
  priceLines: string[];
}

/** 탐색·여행 지도 모두 웹과 같은 판매 유종, 순서, 접근성 이름을 사용한다. */
export function fuelPinProps(item: FuelStationItem) {
  const rows = fuelStationPriceRows(item.prices ?? [], 0);
  const brand = fuelBrand(item.brand_code, item.brand_name);
  const style = resolveMarkerStyle({
    upstreamColor: item.marker_color,
    upstreamIcon: item.marker_icon,
    upstreamCategory: item.category,
  });
  return {
    fuel: { brand, priceLines: fuelMarkerPriceLines(rows) },
    color: style.hex,
    ariaLabel: [
      transportLayerLabel(item.layer),
      item.name,
      brand?.name,
      fuelMarkerPriceSpeech(rows),
      '상세 보기',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/** `MapPin` 모양을 정하는 마커 속성. */
export interface MapPinShape {
  groupCount?: number;
  fuel?: FuelPin;
  ordinal?: number;
  label?: string;
  compact?: boolean;
  selected?: boolean;
  /** 원 안에 그릴 maki 아이콘 이름. */
  icon?: string;
}

/**
 * `MapPin` 원 지름(dp). 아이콘이 든 여행 장소 원은 22(웹 여행 지도와 같다), 아이콘 없는 원은 16, 보조 마커
 * (교통 등)는 12. 고르면 커진다.
 */
export function mapPinSize({ compact, selected, icon, ordinal }: MapPinShape): number {
  if (ordinal) return selected ? 38 : 32;
  if (compact) return selected ? 18 : 12;
  if (icon) return selected ? 26 : 22;
  return selected ? 22 : 16;
}

/**
 * 이름 라벨이 붙은 핀을 지도에 놓는 자리. 내용(원 + 아래 라벨)의 위 끝을 좌표에 두고(`anchor: 'top'`) 원 반지름만큼
 * 올려 **원 중심이 좌표**에 오게 한다. 원만 있는 핀은 기본값(가운데)이 이미 원 중심이라 null.
 * 네이티브(`vworld-map-rn` ≥ 1.0.2 Marker)와 웹(`vworld-map-web` Marker)이 같은 값을 쓴다.
 */
export function mapPinPlacement(
  marker: MapPinShape,
): { anchor: 'left' | 'top'; offset: [number, number] } | null {
  // 오른쪽 가격표의 너비·행 수와 무관하게 상표 중심을 좌표에 고정한다.
  if (marker.fuel) return { anchor: 'left', offset: [-FUEL_CHIP_WIDTH / 2, 0] };
  if (marker.groupCount !== undefined || !marker.label) return null;
  return { anchor: 'top', offset: [0, -mapPinSize(marker) / 2] };
}
