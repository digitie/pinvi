import { useImperativeHandle } from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import type { PlatformVWorldMapProps } from '../components/VWorldMap.types';

type View = { center: [number, number]; zoom: number; heading?: number };

/** 시험용 지도. 앱이 옮기면 실제 지도처럼 옮긴 자리를 화면에 알린다. */
const map = {
  view: { center: [0, 0], zoom: 0 } as View,
  props: null as PlatformVWorldMapProps | null,
};

function show(view: View) {
  map.view = view;
  const [lon, lat] = view.center;
  map.props?.onCameraChanged?.({
    ...view,
    bounds: { sw: [lon - 0.5, lat - 0.5], ne: [lon + 0.5, lat + 0.5] },
  } as Parameters<NonNullable<PlatformVWorldMapProps['onCameraChanged']>>[0]);
}

export function VWorldMapView(props: PlatformVWorldMapProps) {
  map.props = props;
  useImperativeHandle(
    props.ref,
    () => {
      map.view = {
        center: [...(props.initialCenter ?? [0, 0])] as [number, number],
        zoom: props.initialZoom ?? 0,
      };
      return {
        flyTo: ({ center, zoom }: Partial<View>) =>
          show({ center: center ?? map.view.center, zoom: zoom ?? map.view.zoom }),
        zoomTo: (zoom: number) => show({ ...map.view, zoom }),
        fitBounds: ({ sw, ne }: { sw: [number, number]; ne: [number, number] }) =>
          show({ center: [(sw[0] + ne[0]) / 2, (sw[1] + ne[1]) / 2], zoom: 10 }),
      } as never;
    },
    // 처음 자리는 지도를 만들 때 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <div data-testid="map" data-heading={props.heading?.join(',')}>
      {props.drawing?.content}
      {(props.markers ?? []).map((marker) => (
        <button
          key={marker.id}
          aria-label={'표시 ' + (marker.ariaLabel ?? marker.label ?? marker.id)}
          onClick={() => props.onFeaturePress?.(marker)}
        />
      ))}
    </div>
  );
}

/** 지금 보는 자리. */
export const mapView = () => map.view;
/** 손으로 지도를 옮긴다. */
export const dragMap = (center: [number, number], zoom: number) =>
  act(async () => show({ center, zoom }));
/** 두 손가락으로 지도를 돌린다. */
export const turnMap = (heading: number) => act(async () => show({ ...map.view, heading }));
export const pressMarker = async (name: string | RegExp) => {
  const marker = await screen.findByRole('button', {
    name: typeof name === 'string' ? '표시 ' + name : name,
  });
  await act(async () => {
    fireEvent.click(marker);
  });
};
/** 지도 움직임이 끝나기를 기다린다. 끝나기 전의 이동은 한 단계로 묶인다. */
export const settleMap = () =>
  act(async () => new Promise<void>((resolve) => setTimeout(resolve, 350)));

/** 부를 때마다 끝나지 않은 위치 요청을 하나 만든다. 권한 창을 다녀오는 동안도 이 상태다. */
export function pendingLocation(request: {
  mockReturnValueOnce: (value: Promise<unknown>) => unknown;
}) {
  let arrive!: (value: unknown) => void;
  request.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  return (lon: number, lat: number) =>
    act(async () => arrive({ coord: { lon, lat }, accuracy_m: 5, timestamp: 1, source: 'gps' }));
}
/** 권한 창이나 다른 앱에 가려졌다가 돌아온다. */
export async function leaveAndReturn() {
  for (const state of ['hidden', 'visible']) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }
  Reflect.deleteProperty(document, 'visibilityState');
}
