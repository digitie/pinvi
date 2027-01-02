import { useState } from 'react';
import { createStore } from 'zustand';
import { colors } from '@pinvi/design-tokens';
import { Marker, VWorldMapView as NativeVWorldMapView } from 'vworld-map-rn';
import { HeadingLayer } from './HeadingLayer';
import { HeritageZoneLayer } from './HeritageZoneLayer';
import { MapPin } from './MapPin';
import { mapPinPlacement } from './mapPinLayout';
import {
  usesCustomPin,
  type PlatformMarkerItem,
  type PlatformVWorldMapProps,
} from './VWorldMap.types';

/**
 * 네이티브 VWorld 지도(`vworld-map-rn`, MapLibre Native). 기본 마커는 패키지 `markers`로 그대로 넘기고,
 * 이름 라벨·작은 원 마커는 같은 패키지의 `Marker`에 `MapPin` 내용을 넣어 자식으로 그린다.
 */
export function VWorldMapView({
  markers = [],
  heading,
  drawing,
  onFeaturePress,
  onCameraChanged,
  ...props
}: PlatformVWorldMapProps) {
  // 배율은 보는 방향의 부채꼴과 구역 이름만 쓴다. 지도를 다시 그리지 않게 따로 둔다.
  const [zoom] = useState(() => createStore<number>(() => props.initialZoom ?? 14));
  const plain: PlatformMarkerItem[] = [];
  const custom: PlatformMarkerItem[] = [];
  for (const marker of markers) (usesCustomPin(marker) ? custom : plain).push(marker);
  return (
    <NativeVWorldMapView
      {...props}
      markers={plain}
      onFeaturePress={onFeaturePress}
      onCameraChanged={(camera) => {
        zoom.setState(camera.zoom, true);
        onCameraChanged?.(camera);
      }}
    >
      <HeritageZoneLayer zoom={zoom} />
      {heading ? <HeadingLayer coordinate={heading} zoom={zoom} /> : null}
      {drawing ? (
        <Marker id="drawing" lngLat={drawing.coordinate} zIndex={0}>
          {drawing.content}
        </Marker>
      ) : null}
      {custom.map((marker) => (
        <Marker
          key={marker.id}
          id={marker.id}
          lngLat={marker.coordinate}
          {...(mapPinPlacement(marker) ?? {})}
          zIndex={marker.selected ? Math.max(5, marker.zIndex ?? 0) : marker.zIndex}
          ariaLabel={marker.ariaLabel ?? marker.label}
          onPress={() => onFeaturePress?.(marker)}
        >
          <MapPin
            groupCount={marker.groupCount}
            color={marker.color ?? colors.muted}
            fuel={marker.fuel}
            label={marker.label}
            selected={marker.selected}
            compact={marker.compact}
            ordinal={marker.ordinal}
            labelColor={marker.labelColor}
            icon={marker.icon}
            weather={marker.weather}
          />
        </Marker>
      ))}
    </NativeVWorldMapView>
  );
}
