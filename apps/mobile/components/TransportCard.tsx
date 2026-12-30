import { MapActions, MapDetailSheet } from './MapDetailSheet';
import type { ReactNode, Ref } from 'react';
import type { ScrollViewInstance } from 'react-native';
/** 주유소와 교통 시설이 공유하는 지도 하단 카드. */
export function TransportCard({
  title,
  category,
  coord,
  address,
  fuel,
  onClose,
  onBack,
  scrollRef,
  onScrollY,
  children,
}: {
  title: string;
  category?: string;
  coord?: { lat: number; lon: number } | null;
  address?: string | null;
  fuel?: boolean;
  onClose: () => void;
  onBack?: () => void;
  onScrollY?: (offset: number) => void;
  scrollRef?: Ref<ScrollViewInstance>;
  children: ReactNode;
}) {
  return (
    <MapDetailSheet
      title={title}
      category={fuel ? null : category}
      onClose={onClose}
      onBack={onBack}
      scrollRef={scrollRef}
      onScrollY={onScrollY}
    >
      {coord || address ? (
        <MapActions title={title} coord={coord} address={address} fuel={fuel} />
      ) : null}
      {children}
    </MapDetailSheet>
  );
}
