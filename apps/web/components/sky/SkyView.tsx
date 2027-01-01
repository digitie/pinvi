'use client';

import dynamic from 'next/dynamic';
import { loadOpenSky } from './loadOpenSky';
import { useSky } from './SkyContext';
import type { SkyViewProps } from './OpenSky';

const LazyOpenSky = dynamic(() => loadOpenSky().then((module) => module.OpenSky), { ssr: false });

/** 해·달 화면. 연 장소를 가운데 두고 지도 위에 방향을 그린다. 닫으면 지도와 아래 화면이 열기 전으로 돌아간다. */
export function SkyView(props: SkyViewProps) {
  const sky = useSky();
  if (!sky?.target) return null;
  const close = () => {
    props.trail.release();
    sky.close();
  };
  const { lat, lon, date, arrival } = sky.target;
  return (
    // 연 채로 다른 날이나 장소의 줄을 누르면 그 장소로 새로 연다.
    <LazyOpenSky
      key={[lat, lon, date, arrival].join()}
      {...props}
      target={sky.target}
      days={sky.days}
      onClose={close}
    />
  );
}
