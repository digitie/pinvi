import { z } from 'zod';
import { apiClient } from './api';

const str = z.string();
const optional = str.nullish();
const ids = z.array(str).default([]);
const cited = { source_ids: ids };
const period = { start_date: optional, end_date: optional };
const note = z.object({
  ...cited,
  ...period,
  text: str,
  closure_scope: optional,
  menu_id: optional,
});
const facts = z.array(note).default([]);
const link = { title: str, url: str };
const dataSchema = z.object({
  category: z.enum(['restaurant', 'cafe', 'museum', 'gallery', 'general']),
  checked_at: str.refine((value) => Number.isFinite(Date.parse(value))),
  confidence: z.number().int().min(1).max(5).nullish(),
  checked_fields: z.record(str, str).default({}),
  homepage: z.object({ ...link, ...cited, operator: optional, scope: optional }).nullish(),
  sources: z.array(z.object({ id: str, ...link })).default([]),
  photos: z.array(z.object({ id: str, url: str, alt: str, kind: str, source_id: str })).default([]),
  menus: z
    .array(
      z.object({
        ...cited,
        id: str,
        name: str,
        price_krw: z.number().nullable(),
        featured: z.boolean(),
        photo_ids: ids,
      }),
    )
    .default([]),
  classification: z
    .object({
      ...cited,
      code: str.regex(/^\d{8}$/),
      label: str,
      confidence: z.number().int().min(1).max(5),
      reason: str,
      applied: z.boolean().optional(),
    })
    .nullish(),
  tips: z.array(note).max(3).default([]),
  family: facts,
  reviews: facts,
  notices: facts,
  reservations: z
    .array(
      z.object({
        ...cited,
        target: str,
        status: z.enum(['required', 'optional', 'unavailable', 'unknown']),
        deadline: optional,
        method: optional,
        url: optional,
        notes: optional,
      }),
    )
    .default([]),
  visit: z
    .object({
      ...cited,
      hours: optional,
      hours_exceptions: z.array(str).optional(),
      closed_days: optional,
      break_time: optional,
      last_order: optional,
      admission: optional,
      parking: optional,
      last_entry: optional,
    })
    .prefault({}),
  exhibitions: z
    .array(
      z.object({
        ...period,
        ...cited,
        id: str,
        title: str,
        description: str,
        permanent: z.boolean(),
        venue: optional,
        hours: optional,
        admission: optional,
        booking_url: optional,
        url: optional,
        artists: z.union([str, z.array(str)]).nullish(),
        age: optional,
        duration: optional,
        photo_ids: ids,
      }),
    )
    .default([]),
});
export const aiSchema = z.object({
  notice: optional,
  deferred_until: z.iso.datetime({ offset: true }).nullish(),
  status: z.enum(['empty', 'pending', 'ready', 'failed']),
  data: dataSchema.nullable(),
  refreshable: ids,
  refreshing: z.boolean(),
  can_start: z.boolean().default(false),
  needs_consent: z.boolean().default(false),
});
export type AiResult = z.output<typeof aiSchema>;
export type PlaceData = z.output<typeof dataSchema>;
export function readPlace(
  path: string,
  refresh: boolean,
  signal: AbortSignal,
  consent: boolean,
  poiVersion: number,
) {
  if (refresh && consent && !Number.isSafeInteger(poiVersion)) {
    throw new Error('동의할 장소의 버전을 확인할 수 없습니다.');
  }
  const query = refresh && consent ? '?consent=true&poi_version=' + poiVersion : '';
  return apiClient.request(path + (refresh ? '/refresh' : '') + query, {
    schema: aiSchema,
    method: refresh ? 'POST' : 'GET',
    signal,
  });
}
export function koreaDay(time: number) {
  return new Date(time + 9 * 3600000).toISOString().slice(0, 10);
}
export function overlaps(
  event: { start_date?: string | null; end_date?: string | null },
  date: string,
) {
  return (
    (!event.start_date || event.start_date <= date) && (!event.end_date || event.end_date >= date)
  );
}

export type ReportField =
  | 'homepage'
  | 'menus'
  | 'visit'
  | 'notices'
  | 'reservations'
  | 'family'
  | 'tips'
  | 'classification'
  | 'reviews'
  | 'exhibitions'
  | 'photos';
export function reportPlace(path: string, field: ReportField, checked_at: string) {
  return apiClient.request(path + '/report', {
    method: 'POST',
    body: JSON.stringify({ field, checked_at }),
    schema: z.object({ reported: z.literal(true) }),
  });
}
