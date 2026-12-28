import { formatTripDateRange } from './tripDateLabels';
import { tripDaysToMapPoints, type TripMapPoint } from './tripMapPoints';
import type { TripStatus, TripViewDay } from '@pinvi/schemas';
import type { TripResponse } from '@pinvi/schemas';
const TRIP_TITLE_COLLATOR = new Intl.Collator('ko-KR', {
  numeric: true,
  sensitivity: 'base',
});
const UNDATED_TRIP_SORT_DATE = '9999-12-31';

export function tripRegion(
  trip: Pick<TripResponse, 'region_hint' | 'primary_region_code'>,
): string {
  return trip.region_hint ?? trip.primary_region_code ?? '지역 미정';
}

export function isPastTrip(trip: TripResponse): boolean {
  if (!trip.end_date) {
    return false;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(`${trip.end_date}T00:00:00`) < today;
}

function tripSortDate(trip: Pick<TripResponse, 'start_date' | 'end_date'>): string {
  return trip.start_date ?? trip.end_date ?? UNDATED_TRIP_SORT_DATE;
}

export function compareTripsBySchedule(a: TripResponse, b: TripResponse): number {
  const dateCompare = tripSortDate(a).localeCompare(tripSortDate(b));
  if (dateCompare !== 0) {
    return dateCompare;
  }
  const titleCompare = TRIP_TITLE_COLLATOR.compare(a.title, b.title);
  if (titleCompare !== 0) {
    return titleCompare;
  }
  return a.trip_id.localeCompare(b.trip_id);
}

export function visibleTrips(trips: TripResponse[], bucket: 'future' | 'past'): TripResponse[] {
  return trips
    .filter((trip) => (bucket === 'past' ? isPastTrip(trip) : !isPastTrip(trip)))
    .sort(bucket === 'past' ? (a, b) => compareTripsBySchedule(b, a) : compareTripsBySchedule);
}

export type TripDashboardMapPoint = TripMapPoint & {
  tripId: string;
  tripTitle: string;
  tripRegion: string;
  tripDateRange: string;
  tripStatus: TripStatus;
};

export function dashboardPoints(trip: TripResponse, days: TripViewDay[]): TripDashboardMapPoint[] {
  return tripDaysToMapPoints(days).map((point) => ({
    ...point,
    tripId: trip.trip_id,
    tripTitle: trip.title,
    tripRegion: tripRegion(trip),
    tripDateRange: formatTripDateRange(trip.start_date, trip.end_date),
    tripStatus: trip.status,
  }));
}
