import { expect, it } from 'vitest';
import { buildManualPoiCreate, geoCandidateAddressLabel } from './manualPoi';
import { validatePoiDetails, type PoiDetailForm } from './poiDetail';

const point = { lon: 128.9, lat: 37.8 };
it('수동 장소는 주소·지역과 유효한 출처만 보존하고 마지막 순서 뒤에 붙인다', () => {
  const candidate = {
    address: { road: '해안로' },
    region: { sido_name: '강원' },
    source: ' map ',
    distance_m: 0,
    confidence: NaN,
  };
  const addressLabel = geoCandidateAddressLabel(candidate);
  expect(addressLabel).toBe('해안로');
  const request = buildManualPoiCreate(
    { title: '  정문 ', coord: point, candidate, addressLabel },
    3,
    'ab',
  );
  expect(request).toMatchObject({
    day_index: 3,
    sort_order: 'abm',
    feature_id: null,
    source: 'manual',
    feature_snapshot: {
      name: '정문',
      title: '정문',
      coord: point,
      address: candidate.address,
      region: candidate.region,
      address_label: '해안로',
    },
  });
  expect(request.feature_snapshot.reverse_geocode).toEqual({ source: 'map', distance_m: 0 });
});
it('이름이 비거나 입력 범위를 벗어나면 요청을 만들지 않는다', () => {
  const input = { title: '약속', coord: point, candidate: null, addressLabel: null };
  expect(() => buildManualPoiCreate({ ...input, title: ' ' }, 1, null)).toThrow();
  expect(() => buildManualPoiCreate({ ...input, coord: { lon: 37, lat: 128 } }, 1, null)).toThrow();
});
const form: PoiDetailForm = {
  arrival: '2026-02-28T09:00',
  departure: '2026-02-28T09:20',
  budget: '0',
  actual: '',
  note: '',
  url: '',
  icon: 'marker',
  color: 'P-08',
};
it('실제 날짜와 시각 순서를 확인하고 빈 시각은 허용한다', () => {
  expect(validatePoiDetails(form)).toBeNull();
  expect(validatePoiDetails({ ...form, departure: '' })).toBeNull();
  expect(validatePoiDetails({ ...form, departure: '2026-02-28T08:59' })).toContain('출발');
  expect(validatePoiDetails({ ...form, departure: '2026-02-29T08:59' })).toContain('유효한');
});
