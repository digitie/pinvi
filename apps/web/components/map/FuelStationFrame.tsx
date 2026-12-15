'use client';

/** Fuel의 stationShareUrl 계약. 출발지나 사용자 위치를 전달하지 않는다. */
export function fuelStationUrl(
  origin: string,
  key: string,
  coord: { lon: number; lat: number },
  product: string,
) {
  const url = new URL(origin);
  if (
    url.protocol !== 'https:' ||
    !url.hostname.startsWith('pinvi.') ||
    !/^[1-9]\d*$/.test(key) ||
    !Number.isSafeInteger(Number(key)) ||
    !['B027', 'D047', 'B034', 'K015'].includes(product)
  )
    return null;
  url.hostname = url.hostname.replace(/^pinvi\./, 'fuel.');
  url.search = new URLSearchParams({
    latitude: String(coord.lat),
    longitude: String(coord.lon),
    product,
    station: key,
  }).toString();
  return url.href;
}

export function FuelStationFrame({ src, name }: { src: string; name: string }) {
  return (
    <div className="space-y-2">
      <iframe
        title={name + ' Fuel 상세'}
        src={src}
        referrerPolicy="no-referrer"
        allow="clipboard-write; web-share"
        className="h-[62dvh] w-full rounded-lg border border-hairline"
      />
      <a
        className="focus-ring inline-flex min-h-11 items-center text-sm font-semibold underline"
        href={src}
        target="_blank"
        rel="noreferrer"
      >
        Fuel에서 열기
      </a>
    </div>
  );
}
