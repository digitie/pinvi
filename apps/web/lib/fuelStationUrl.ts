import type { FuelStationItem, FuelStationPriceDistributionResponse } from '@pinvi/schemas';

export function stationShareLink(
  item: FuelStationItem,
  response: FuelStationPriceDistributionResponse | null,
) {
  if (
    !item.coord ||
    !response?.public_station_key ||
    response.station_id !== item.natural_key?.trim()
  )
    return null;
  return fuelStationUrl(
    window.location.origin,
    response.public_station_key,
    item.coord,
    response.distribution.product_code,
  );
}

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
    !Number.isFinite(coord.lat) ||
    coord.lat < 32 ||
    coord.lat > 39.5 ||
    !Number.isFinite(coord.lon) ||
    coord.lon < 124 ||
    coord.lon > 132 ||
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
