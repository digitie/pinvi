import { z } from 'zod';
import { Iso8601Schema } from './common';

/** 발령 하나. `kind`와 `issuer`는 원본의 이름 그대로다. */
export const LandslideNoticeSchema = z.object({
  kind: z.string().min(1),
  /** 경보, 주의보, 그 밖의 종류. */
  level: z.enum(['warning', 'advisory', 'other']).catch('other'),
  issuer: z.string().min(1),
  issued_at: Iso8601Schema,
});
export type LandslideNotice = z.infer<typeof LandslideNoticeSchema>;

/**
 * `GET /features/{id}/landslide-notice` — 이 장소의 시군구에 발효 중인 산사태 예보.
 *
 * `ok`일 때만 빈 목록이 "발효 중인 것 없음"이다. 모르는 상태는 `unknown`으로 읽는다. 어긋난 발령을 조용히 빼면 없는 것처럼 보이므로
 * 하나라도 어긋나면 응답 전체가 오류다.
 */
export const LandslideNoticeResponseSchema = z.object({
  status: z.enum(['ok', 'partial', 'stale', 'unknown']).catch('unknown'),
  as_of: Iso8601Schema.nullable().default(null),
  /** 높은 것부터. */
  notices: z.array(LandslideNoticeSchema),
});
export type LandslideNoticeResponse = z.infer<typeof LandslideNoticeResponseSchema>;
