'use client';
import { PhoneLink } from '@/components/map/DetailLinks';
import { InfoPopoverButton } from '@/components/trips/TripInfoPopovers';
import { directionsLinks } from '@kor-travel/ui/map-directions';
import { copyText, shareText } from '@kor-travel/ui/share-text';
import { useState } from 'react';
import { Copy, MapPin, Navigation, Phone, Share2, Store } from 'lucide-react';
import { fuelStationFacilities } from '@pinvi/domain';
import type { FuelStationItem } from '@pinvi/schemas';

const action =
  'focus-ring inline-flex min-h-11 items-center justify-center gap-1 rounded-full bg-surface-soft px-2.5 text-sm font-semibold hover:bg-surface-soft';

const COPY_FAILED = '아래 주소를 길게 눌러 복사하세요.';

type Destination = Pick<FuelStationItem, 'name' | 'address' | 'coord'>;

export function Directions({ item, category }: { item: Destination; category: string }) {
  if (!item.coord) return null;
  const place = {
    name: item.name,
    address: item.address.road ?? item.address.jibun,
    latitude: item.coord.lat,
    longitude: item.coord.lon,
  };
  const to = directionsLinks(place, {
    appName: typeof window === 'undefined' ? 'PinVi' : window.location.origin,
  });
  const links = [
    ['네이버지도', to.naverApp],
    ['웹 지도', to.naverWeb],
    ['카카오맵', to.kakao],
    ['Google 지도', to.google],
    ['Apple 지도', to.apple],
  ] as const;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">목적지로 길찾기</h3>
      <p className="text-xs text-muted">
        {category === '주차장' ? '주차장이' : category + '가'} 도착지로 지정됩니다.
      </p>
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

export function FuelStationActions({
  item,
  category = '주유소',
  directions = true,
}: {
  item: Destination;
  category?: string;
  directions?: boolean;
}) {
  const [notice, setNotice] = useState('');
  const [open, show] = useState(false);
  const address = item.address.road ?? item.address.jibun ?? '';
  async function share() {
    const result = await shareText({ title: item.name, text: item.name + ' ' + address }, address);
    if (result === 'cancelled') return;
    if (result === 'shared') setNotice('');
    else setNotice(result === 'copied' ? '공유창 대신 주소를 복사했어요.' : COPY_FAILED);
  }
  async function copy() {
    setNotice((await copyText(address)) ? '주소를 복사했어요.' : COPY_FAILED);
  }
  return (
    <div className="space-y-2">
      <div className="fuel-actions flex flex-wrap gap-1.5">
        {address && (
          <>
            <button type="button" className={action} onClick={() => void share()}>
              <Share2 size={15} aria-hidden />
              주소 공유
            </button>
            <button type="button" className={action} onClick={() => void copy()}>
              <Copy size={15} aria-hidden />
              주소 복사
            </button>
          </>
        )}
        {directions && item.coord && (
          <button type="button" className={action} aria-expanded={open} onClick={() => show(!open)}>
            <Navigation size={15} aria-hidden />
            길찾기
          </button>
        )}
      </div>
      {open && <Directions item={item} category={category} />}
      <p role="status" className="text-xs text-muted empty:hidden">
        {notice}
      </p>
    </div>
  );
}
export function FuelContact({ item, url }: { item: FuelStationItem; url: string | null }) {
  const address = item.address.road ?? item.address.jibun;
  const facilities = fuelStationFacilities(item);
  return (
    <section className="fuel-contact">
      <div className="flex flex-wrap items-center justify-between">
        <div className="flex items-center">
          <h3 className="font-semibold">주유소 정보</h3>
          <InfoPopoverButton label="주유소 정보 안내">
            오피넷에 등록된 주소와 전화번호, 편의시설입니다. 실제 운영 여부는 방문 전 주유소에
            확인하세요.
          </InfoPopoverButton>
        </div>
        {url && (
          <a
            className="focus-ring inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
            href={url}
            target="_blank"
            rel="noreferrer"
          >
            Fuel에서 열기
          </a>
        )}
      </div>
      <dl className="divide-y divide-hairline text-sm">
        {address && (
          <div className="grid grid-cols-[5.5rem_1fr] gap-2 py-3">
            <dt className="flex items-center gap-1 text-muted">
              <MapPin size={16} aria-hidden />
              주소
            </dt>
            <dd className="select-text">{address}</dd>
          </div>
        )}
        {item.phone && (
          <div className="grid grid-cols-[5.5rem_1fr] gap-2 py-3">
            <dt className="flex items-center gap-1 text-muted">
              <Phone size={16} aria-hidden />
              전화
            </dt>
            <dd>
              <PhoneLink phone={item.phone} className="focus-ring text-primary underline">
                {item.phone}
              </PhoneLink>
            </dd>
          </div>
        )}
        {facilities.length > 0 && (
          <div data-testid="fuel-facilities" className="grid grid-cols-[5.5rem_1fr] gap-2 py-3">
            <dt className="flex items-center gap-1 text-muted">
              <Store size={16} aria-hidden />
              편의시설
            </dt>
            <dd className="flex flex-wrap gap-1">
              {facilities.map((name) => (
                <span className="rounded-full border border-hairline px-2 py-0.5" key={name}>
                  {name}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
