import { colors } from '@pinvi/design-tokens';
import { useCallback, useImperativeHandle, useRef } from 'react';
import { View, type ViewStyle } from 'react-native';
import {
  Marker,
  RouteLine,
  VWorldMapView,
  useMapSelector,
  type MapLibreMap,
  type VWorldLayerType,
} from 'vworld-map-web';
import { HERITAGE_ZONE_LINES, zoneLabel, type ZoneKind, type ZoneLines } from '@pinvi/domain';
import type { MarkerItem, VWorldMapType } from 'vworld-map-core';
import { usesCustomPin, type PlatformVWorldMapProps } from './VWorldMap.types';
import { useHeritageZones } from '../lib/heritageZones';
import { toMapLibrePadding } from '../lib/mapPadding';
import { MapPin } from './MapPin';
import { ZoneLabel } from './ZoneLabel';
import { mapPinPlacement } from './mapPinLayout';
import { Muted } from './ui';

const layers: Record<VWorldMapType, VWorldLayerType> = {
  base: 'Base',
  satellite: 'Satellite',
  hybrid: 'Hybrid',
  gray: 'gray',
  midnight: 'midnight',
};
/** native wrapper의 원형 마커 표현을 그대로 유지하고 지도 생명주기는 public Marker가 소유한다. */
function markerCircle(marker: MarkerItem): ViewStyle {
  const size = marker.selected ? 28 : marker.highlighted ? 24 : 20;
  return {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: marker.color ?? colors.primary,
    borderWidth: marker.selected ? 3 : marker.highlighted ? 2 : 0,
    borderColor: colors.canvas,
  };
}

const { casing, designated, buffer } = HERITAGE_ZONE_LINES;
/** 그릴 때마다 새 배열을 주면 `RouteLine`이 선을 지우고 다시 얹는다. */
const BUFFER_DASH = [...buffer.dash];

function ZoneName({ zone, data }: { zone: ZoneKind; data: ZoneLines }) {
  const { at, anchor, minZoom } = zoneLabel(zone, data);
  return useMapSelector(({ zoom }) => zoom >= minZoom) ? (
    <Marker lngLat={at} anchor={anchor} className="pointer-events-none">
      <ZoneLabel zone={zone} />
    </Marker>
  ) : null;
}

/** 앱의 `HeritageZoneLayer`와 같은 선. */
function HeritageZones() {
  const lines = useHeritageZones((state) => state.shown?.lines);
  return (
    <>
      {lines?.buffer ? (
        <>
          <RouteLine
            id="pinvi-heritage-buffer-casing"
            data={lines.buffer}
            color={casing.color}
            width={buffer.width + casing.extra}
          />
          <RouteLine
            id="pinvi-heritage-buffer"
            data={lines.buffer}
            color={buffer.color}
            width={buffer.width}
            dashArray={BUFFER_DASH}
          />
          <ZoneName zone="buffer" data={lines.buffer} />
        </>
      ) : null}
      {lines?.designated ? (
        <>
          <RouteLine
            id="pinvi-heritage-designated-casing"
            data={lines.designated}
            color={casing.color}
            width={designated.width + casing.extra}
          />
          <RouteLine
            id="pinvi-heritage-designated"
            data={lines.designated}
            color={designated.color}
            width={designated.width}
          />
          <ZoneName zone="designated" data={lines.designated} />
        </>
      ) : null}
    </>
  );
}

export function WebVWorldMap({
  ref,
  apiKey,
  initialCenter,
  initialZoom,
  mapType = 'base',
  markers = [],
  drawing,
  onCameraChanged,
  onFeaturePress,
  style,
}: PlatformVWorldMapProps) {
  const mapRef = useRef<MapLibreMap | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      flyTo: ({ center, zoom, durationMs }) => {
        mapRef.current?.flyTo({ center, zoom, duration: durationMs });
      },
      fitBounds: ({ sw, ne }, options) => {
        mapRef.current?.fitBounds([sw, ne], {
          // rn 1.0.2부터 paddingPx는 면별 객체도 받는다 — MapLibre GL은 네 면을 모두 요구한다.
          padding: toMapLibrePadding(options?.paddingPx),
          duration: options?.durationMs,
        });
      },
      zoomTo: (zoom, durationMs) => {
        mapRef.current?.zoomTo(zoom, { duration: durationMs });
      },
    }),
    [],
  );
  const notifyCamera = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const center = map.getCenter(),
      bounds = map.getBounds();
    const ne = bounds.getNorthEast(),
      sw = bounds.getSouthWest();
    onCameraChanged?.({
      center: [center.lng, center.lat],
      zoom: map.getZoom(),
      heading: map.getBearing(),
      bounds: { ne: [ne.lng, ne.lat], sw: [sw.lng, sw.lat] },
    });
  }, [onCameraChanged]);
  return (
    <View style={[{ flex: 1, position: 'relative' }, style]}>
      <VWorldMapView
        apiKey={apiKey}
        layerType={layers[mapType]}
        center={initialCenter}
        zoom={initialZoom}
        navigation={false}
        geolocate={false}
        scale={false}
        style={{ position: 'absolute', inset: 0 }}
        onLoad={(map) => {
          mapRef.current = map;
          notifyCamera();
        }}
        onMoveEnd={notifyCamera}
        // vworld-map-web 1.1.0 `errorFallback`(옛 `fallback`은 deprecated) — 스타일 실패·시간 초과까지 같은 안내.
        // 공용 `MapStatusOverlay`는 웹 DOM 부품이라 RN 앱은 자체 문구를 둔다(common consumers §10: mobile 대상 밖).
        errorFallback={<Muted>지도를 표시하지 못했습니다. 잠시 후 다시 시도해 주세요.</Muted>}
        loadTimeoutMs={15_000}
      >
        <HeritageZones />
        {drawing ? (
          <Marker lngLat={drawing.coordinate} zIndex={0}>
            {drawing.content}
          </Marker>
        ) : null}
        {markers.map((marker) => (
          <Marker
            key={marker.id}
            lngLat={marker.coordinate}
            {...(mapPinPlacement(marker) ?? {})}
            zIndex={marker.selected ? Math.max(5, marker.zIndex ?? 0) : marker.zIndex}
            ariaLabel={marker.ariaLabel ?? marker.title ?? marker.label}
            interactionId={marker.id}
            onClick={() => onFeaturePress?.(marker)}
          >
            {usesCustomPin(marker) ? (
              <MapPin
                groupCount={marker.groupCount}
                color={marker.color ?? colors.muted}
                label={marker.label}
                selected={marker.selected}
                compact={marker.compact}
                ordinal={marker.ordinal}
                labelColor={marker.labelColor}
                icon={marker.icon}
                weather={marker.weather}
              />
            ) : (
              <View style={markerCircle(marker)} />
            )}
          </Marker>
        ))}
      </VWorldMapView>
    </View>
  );
}
