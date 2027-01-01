import type { TripViewDay } from '@pinvi/schemas';
import { extractCoord } from './tripMapPoints';

/** 일자의 일출·일몰 기준 장소. 서버가 이름으로 알려 주는 장소이고, 없으면 좌표가 있는 첫 장소다. */
export function skyPlaceOfDay(
  day: Pick<TripViewDay, 'rise_set' | 'rise_set_reference' | 'effective_date' | 'pois'>,
) {
  const { rise_set: riseSet, rise_set_reference: name, effective_date: date } = day;
  if (riseSet?.status !== 'success' || !name) return null;
  const places = day.pois.flatMap((poi) => {
    const coord = extractCoord(poi.feature);
    return coord ? [{ poi, coord }] : [];
  });
  const place = places.find(({ poi }) => poi.title === name) ?? places[0];
  if (!place) return null;
  const { lat, lon } = place.coord;
  return { name: place.poi.title ?? name, lat, lon, date, arrival: place.poi.planned_arrival_at };
}
