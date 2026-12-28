import { CoordSchema, type PoiCreate } from '@pinvi/schemas';
import { appendRank } from './poiRank';

export type GeoCandidate = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function firstText(source: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = cleanText(source[key]);
    if (value) return value;
  }
  return null;
}

function nestedAddressLabel(value: unknown): string | null {
  if (typeof value === 'string') return cleanText(value);
  if (!isRecord(value)) return null;
  return firstText(value, [
    'label',
    'full',
    'full_address',
    'road',
    'road_address',
    'jibun',
    'jibun_address',
    'addr',
    'name',
  ]);
}

function regionLabel(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const direct = firstText(value, ['label', 'full_name', 'name', 'legal_dong_name', 'emd_name']);
  if (direct) return direct;
  const joined = [value.sido_name, value.sigungu_name, value.emd_name]
    .map(cleanText)
    .filter(Boolean)
    .join(' ');
  return joined || null;
}

export function geoCandidateAddressLabel(candidate: GeoCandidate | null): string | null {
  if (!candidate) return null;
  return (
    firstText(candidate, [
      'address_label',
      'road_address',
      'jibun_address',
      'full_address',
      'address_name',
      'addr',
    ]) ??
    nestedAddressLabel(candidate.address) ??
    regionLabel(candidate.region) ??
    cleanText(candidate.name) ??
    null
  );
}

export interface ManualPoiCreateInput {
  title: string;
  coord: { lon: number; lat: number };
  addressLabel: string | null;
  candidate: GeoCandidate | null;
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function buildManualPoiSnapshot(input: ManualPoiCreateInput): Record<string, unknown> {
  const candidate = input.candidate;
  const snapshot: Record<string, unknown> = {
    coord: { lon: input.coord.lon, lat: input.coord.lat },
    name: input.title,
    title: input.title,
    kind: 'place',
    marker_color: 'P-08',
    marker_icon: 'marker',
    source: 'manual',
  };

  if (input.addressLabel) snapshot.address_label = input.addressLabel;
  if (candidate) {
    const address = candidate.address;
    if (isRecord(address) || typeof address === 'string') {
      snapshot.address = address;
    } else if (input.addressLabel) {
      snapshot.address = { label: input.addressLabel };
    }
    if (isRecord(candidate.region)) snapshot.region = candidate.region;

    const reverseGeocode: Record<string, unknown> = {};
    const source = cleanText(candidate.source);
    const distanceM = optionalNumber(candidate.distance_m);
    const confidence = optionalNumber(candidate.confidence);
    if (source) reverseGeocode.source = source;
    if (distanceM != null) reverseGeocode.distance_m = distanceM;
    if (confidence != null) reverseGeocode.confidence = confidence;
    if (Object.keys(reverseGeocode).length > 0) snapshot.reverse_geocode = reverseGeocode;
  } else if (input.addressLabel) {
    snapshot.address = { label: input.addressLabel };
  }

  return snapshot;
}

export function buildManualPoiCreate(
  input: ManualPoiCreateInput,
  dayIndex: number,
  last: string | null,
): PoiCreate {
  const title = input.title.trim();
  if (!title) throw new Error('장소 이름을 입력하세요.');
  const coord = CoordSchema.parse(input.coord);
  return {
    day_index: dayIndex,
    sort_order: appendRank(last),
    feature_id: null,
    feature_snapshot: buildManualPoiSnapshot({ ...input, title, coord }),
    source: 'manual',
    custom_marker_color: 'P-08',
    custom_marker_icon: 'marker',
    currency: 'KRW',
  };
}
