'use client';
import { useRef, useState } from 'react';
import type { FuelStationItem } from '@pinvi/schemas';

const action =
  'focus-ring inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline px-3 text-sm font-semibold hover:bg-surface-soft';

function Directions({ item }: { item: FuelStationItem }) {
  if (!item.coord) return null;
  const { lat, lon } = item.coord;
  const name = encodeURIComponent(item.name);
  const dest = lat + ',' + lon;
  const query = encodeURIComponent(
    [item.name, item.address.road ?? item.address.jibun].filter(Boolean).join(' '),
  );
  const params = new URLSearchParams({
    dlat: String(lat),
    dlng: String(lon),
    dname: item.name,
    appname: typeof window === 'undefined' ? 'PinVi' : window.location.origin,
  });
  const links = [
    ['네이버지도', 'nmap://route/car?' + params.toString()],
    ['웹 지도', 'https://map.naver.com/p/search/' + query],
    ['카카오맵', 'https://map.kakao.com/link/to/' + name + ',' + dest],
    [
      'Google 지도',
      'https://www.google.com/maps/dir/?' +
        new URLSearchParams({ api: '1', destination: dest, travelmode: 'driving' }),
    ],
    [
      'Apple 지도',
      'https://maps.apple.com/directions?' +
        new URLSearchParams({ destination: dest, mode: 'driving' }),
    ],
  ] as const;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">목적지로 길찾기</h3>
      <p className="text-xs text-muted">주유소가 도착지로 지정됩니다.</p>
      <div className="flex flex-wrap gap-2">
        {links.map(([label, href]) => (
          <a key={label} className={action} href={href} rel="noreferrer" target="_blank">
            {label}
          </a>
        ))}
      </div>
    </section>
  );
}

function ShareStation({ item, url }: { item: FuelStationItem; url: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const address = item.address.road ?? item.address.jibun ?? '';
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('주유소 상세 공유 링크를 복사했습니다.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setNotice('선택한 링크를 복사해 주세요.');
    }
  }
  async function share(locationOnly: boolean) {
    if (!navigator.share) {
      setNotice('앱 공유창을 지원하지 않는 브라우저입니다. 주소나 링크를 복사해 주세요.');
      return;
    }
    const map =
      item.coord &&
      'https://map.kakao.com/link/map/' +
        encodeURIComponent(item.name) +
        ',' +
        item.coord.lat +
        ',' +
        item.coord.lon;
    try {
      await navigator.share({
        title: item.name,
        text: locationOnly ? [item.name, address].join(' ') : address,
        url: locationOnly && map ? map : url,
      });
      setNotice('공유창에 전달했습니다.');
    } catch (error) {
      setNotice(
        error instanceof DOMException && error.name === 'AbortError'
          ? '공유를 취소했습니다.'
          : '공유창을 열지 못했습니다.',
      );
    }
  }
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">공유</h3>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="focus-ring inline-flex min-h-11 items-center text-sm font-semibold underline"
        >
          Fuel에서 열기
        </a>
      </div>
      <label className="block text-xs text-muted">
        주유소 상세 링크
        <input
          className="focus-ring mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-surface px-3 text-sm text-ink"
          ref={input}
          readOnly
          value={url}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={action} onClick={() => void copy()}>
          링크 복사
        </button>
        <button type="button" className={action} onClick={() => void share(true)}>
          마이현대로 위치 공유
        </button>
        <button type="button" className={action} onClick={() => void share(false)}>
          다른 앱으로 공유
        </button>
      </div>
      <p className="text-xs text-muted">
        휴대폰 공유창에서 마이현대를 선택하세요. 목록에 없으면 주유소 주소를 복사해 앱 지도에서
        검색할 수 있습니다.
      </p>
      <p role="status" className="text-sm">
        {notice}
      </p>
    </section>
  );
}

export function FuelStationActions({ item, url }: { item: FuelStationItem; url: string | null }) {
  return (
    <>
      <Directions item={item} />
      {url && <ShareStation key={url} item={item} url={url} />}
    </>
  );
}
