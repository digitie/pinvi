import { z } from 'zod';

const site = {
  provider_id: z.string().min(1),
  name: z.string(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
};
const page = { collected_at: z.string(), has_more: z.boolean() };
const count = z.number().int().nonnegative();

export const ShelterInfoSchema = z.object({
  route_no: z.string().nullable(),
  route_name: z.string().nullable(),
  direction: z.string().nullable(),
  parking_spaces: count.nullable(),
  has_toilet: z.boolean().nullable(),
  amenities: z.string().nullable(),
  reference_date: z.string().nullable(),
  cctv_count: count.nullable(),
});

export const ParkingSchema = z.object({
  ...site,
  source: z.enum(['15134478', '15099883']),
  address: z.string().nullable(),
  capacity: count.nullable(),
  available_spaces: count.nullable(),
  availability_collected_at: z.string().nullable(),
  free_minutes: count.nullable(),
});

export const EvStationSchema = z.object({
  ...site,
  address: z.string().nullable(),
  operator: z.string().nullable(),
  hours: z.string().nullable(),
  total: count,
  available: count,
  max_kw: z.number().nullable(),
  chargers: z.array(
    z.object({
      id: z.string(),
      kind: z.string().nullable(),
      kw: z.number().nullable(),
      status: z.string().nullable(),
      updated: z.string().nullable(),
    }),
  ),
});

export const ShelterSchema = ShelterInfoSchema.extend({
  ...site,
  facility_type: z.literal('rest_area'),
  road_address: z.string().nullable(),
  lot_address: z.string().nullable(),
});

/** 유람선과 도선 항로. 자료에 좌표가 없다. */
export const SmallFerrySchema = z.object({
  ...site,
  departure_name: z.string().nullable(),
  arrival_name: z.string().nullable(),
  departure_address: z.string().nullable(),
  distance_km: z.number().nullable(),
  reference_date: z.string().nullable(),
});

/** 국립공원 주차장. 자료에 좌표와 남은 자리가 없다. */
export const ParkLotSchema = z.object({
  provider_id: z.string().min(1),
  name: z.string(),
  address: z.string().nullable(),
  capacity: count.nullable(),
  large_spaces: count.nullable(),
  small_spaces: count.nullable(),
});
export type ParkLot = z.infer<typeof ParkLotSchema>;

/** `GET /transport/national-parks/parking?park_id=` — 공원 번호가 똑같은 주차장만. */
export const ParkLotsSchema = z.object({
  park_id: z.string(),
  park_name: z.string().nullable(),
  reference_date: z.string().nullable(),
  items: z.array(ParkLotSchema),
});
export type ParkLots = z.infer<typeof ParkLotsSchema>;

export const MobilityPageSchema = z.discriminatedUnion('dataset', [
  z.object({
    ...page,
    dataset: z.enum(['parking', 'parking-live']),
    items: z.array(ParkingSchema),
  }),
  z.object({ ...page, dataset: z.literal('ev'), items: z.array(EvStationSchema) }),
  z.object({ ...page, dataset: z.literal('shelters'), items: z.array(ShelterSchema) }),
  z.object({ ...page, dataset: z.literal('small-ferry'), items: z.array(SmallFerrySchema) }),
]);
export type MobilityPage = z.infer<typeof MobilityPageSchema>;
export type MobilityDataset = MobilityPage['dataset'];
export type Parking = z.infer<typeof ParkingSchema>;
export type EvStation = z.infer<typeof EvStationSchema>;
export type SmallFerry = z.infer<typeof SmallFerrySchema>;
export type Shelter = z.infer<typeof ShelterSchema>;

/** 이름 검색의 첫 페이지가 완전할 때만 장소와 연결한다. 동명·주소 누락은 제외한다. */
export function matchParkingLot(
  page: MobilityPage,
  place: { name: string; address_line?: string | null },
  offset: number,
): Parking | null {
  if (
    offset !== 0 ||
    page.has_more ||
    (page.dataset !== 'parking' && page.dataset !== 'parking-live')
  ) {
    return null;
  }
  const address = place.address_line?.trim();
  if (!address || !place.name.trim()) return null;
  const hits = page.items.filter(
    (row) => row.name.trim() === place.name.trim() && row.address?.trim() === address,
  );
  return hits.length === 1 ? (hits[0] ?? null) : null;
}
