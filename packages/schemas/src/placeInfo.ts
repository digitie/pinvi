import { z } from 'zod';
import { Iso8601Schema } from './common';

/**
 * 서버가 만든 자료 칸. 웹과 앱은 같은 모양을 그린다(`docs/design/new-source-data.md`).
 *
 * 서버가 먼저 바뀌어도 상세가 열려야 하므로, 모르는 칸은 버리고 읽을 수 있는 것만 쓴다.
 */
export const InfoRowSchema = z.object({
  title: z.string().min(1),
  line: z.string().nullish(),
  /** 줄 오른쪽 끝의 짧은 값(거리, 가격, 수). */
  aside: z.string().nullish(),
  /** 줄 아래 표시. */
  tag: z.string().nullish(),
});
export type InfoRow = z.infer<typeof InfoRowSchema>;

const InfoFactSchema = z.object({ label: z.string().min(1), value: z.string().min(1) });

/** 묶음 하나. 있는 것만 위에서부터 적은 순서로 그린다. */
export const InfoBlockSchema = z.object({
  head: z.string().nullish(),
  facts: z.array(InfoFactSchema).default([]),
  text: z.string().nullish(),
  rows: z.array(InfoRowSchema).default([]),
  /** 접어 두는 줄. 지난 이력이나 목록의 나머지다. */
  fold: z.object({ title: z.string().min(1), rows: z.array(InfoRowSchema).min(1) }).nullish(),
  /** 짧은 이름과 값이 날마다 이어지는 줄. */
  days: z
    .array(z.object({ label: z.string(), value: z.string(), strong: z.boolean().default(false) }))
    .default([]),
  /** 서로 견주기만 하는 막대. `value`는 0~100이고 숫자는 보이지 않는다. */
  bars: z
    .array(
      z.object({
        label: z.string(),
        value: z.number().min(0).max(100),
        mark: z.string().nullish(),
        strong: z.boolean().default(false),
      }),
    )
    .default([]),
  note: z.string().nullish(),
  link: z.object({ label: z.string().min(1), url: z.string().regex(/^https?:\/\//) }).nullish(),
  source: z.string().nullish(),
});
export type InfoBlock = z.infer<typeof InfoBlockSchema>;

export const InfoSectionSchema = z.object({
  /** 아이콘과 시험이 쓰는 이름. 모르는 값이면 기본 아이콘이다. */
  id: z.string().min(1),
  title: z.string().min(1),
  /** 접었을 때 보이는 한 줄. */
  summary: z.string().nullish(),
  tone: z.enum(['warn', 'plain']).catch('plain').default('plain'),
  blocks: z.array(InfoBlockSchema),
});
export type InfoSection = z.infer<typeof InfoSectionSchema>;

/** 선정된 사실 한 줄(100대 명산, 백년가게). */
export const PlacePickSchema = z.object({ title: z.string().min(1), line: z.string().min(1) });
export type PlacePick = z.infer<typeof PlacePickSchema>;

/** 한국민족문화대백과사전의 글. 있으면 위키백과 대신 보인다. */
export const PlaceArticleSchema = z.object({
  headword: z.string().min(1),
  meta: z.string().nullish(),
  text: z.string().min(1),
  url: z
    .string()
    .regex(/^https?:\/\//)
    .nullish(),
  citation: z.string().min(1),
});
export type PlaceArticle = z.infer<typeof PlaceArticleSchema>;

/** `GET /features/{id}/safety` — 상세 맨 위 "출발 전 확인". 어긋난 칸을 조용히 빼면 없는 것처럼 보이므로 통째로 오류다. */
export const FeatureSafetySchema = z.object({
  sections: z.array(InfoSectionSchema),
  /** 산불위험예보를 이번에 읽지 못했다. 예보가 없거나 이 기능이 꺼져 있으면 `false`다. */
  wildfire_unread: z.boolean().default(false),
});
export type FeatureSafety = z.infer<typeof FeatureSafetySchema>;

/** 기상특보 수집이 끊겼다. 지금 어떤 특보가 있는지 모른다. */
export const AlertCheckSchema = z.object({
  /** weather가 특보를 마지막으로 받은 시각. */
  last_success_at: Iso8601Schema,
  /** 그때 유효하던 특보 이름. 이 지점의 것을 모르면 비어 있다. */
  last_alerts: z.array(z.string()).default([]),
});
export type AlertCheck = z.infer<typeof AlertCheckSchema>;

/** 여행 일정의 장소 줄에 붙는 표시. */
export const SafetySignSchema = z.object({
  kind: z.string(),
  text: z.string().min(1),
  tone: z.enum(['warn', 'plain']).catch('plain').default('plain'),
});
export type SafetySign = z.infer<typeof SafetySignSchema>;

/** 국가유산 지정·보호구역의 선. `GET /features/{id}/heritage-zones`. */
const RingSchema = z.array(z.tuple([z.number(), z.number()]).rest(z.number())).min(4);
export const HeritageZoneSchema = z.object({
  title: z.string(),
  /** `designated`는 지정구역(빨간 선), `buffer`는 보호구역(검은 점선). */
  zone: z.enum(['designated', 'buffer']),
  geometry: z.object({
    type: z.literal('MultiPolygon'),
    coordinates: z.array(z.array(RingSchema)),
  }),
});
export type HeritageZone = z.infer<typeof HeritageZoneSchema>;
export const HeritageZonesSchema = z.object({ zones: z.array(HeritageZoneSchema) });
export type HeritageZones = z.infer<typeof HeritageZonesSchema>;
