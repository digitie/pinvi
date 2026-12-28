import { TripDayForecast } from '@/components/trips/TripDayForecast';
import { notFound } from 'next/navigation';

export default async function WeatherPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string; day_index: string }>;
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const { tripId, day_index } = await params;
  const { date } = await searchParams;
  if (
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(tripId) ||
    !/^[1-9]\d*$/.test(day_index) ||
    !Number.isSafeInteger(Number(day_index)) ||
    typeof date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    notFound();
  return (
    <TripDayForecast
      key={tripId + ':' + day_index + ':' + date}
      tripId={tripId}
      day={Number(day_index)}
      date={date}
    />
  );
}
