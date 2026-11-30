import {
  cardIntroduction,
  introductionThumbnail,
  sourceAttributionLine,
  unverifiedIntroductionThumbnail,
  type IntroductionThumbnail,
  type UnverifiedIntroductionThumbnail,
} from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';

/** 팝업 대표 사진 — 공공누리 유형 확인(`licenseUrl` 링크) 또는 미확인(`notice` 안내, 국가유산 ADR-081). */
export type FeaturePopupThumbnail = IntroductionThumbnail | UnverifiedIntroductionThumbnail;

/** 유형 미확인 사진인가(공공누리 링크 대신 안내를 붙인다). */
export function isUnverifiedPopupThumbnail(
  thumbnail: FeaturePopupThumbnail,
): thumbnail is UnverifiedIntroductionThumbnail {
  return 'notice' in thumbnail;
}

export interface FeaturePopupMedia {
  /**
   * 대표 사진 1장 + 반드시 함께 붙일 출처·공공누리(또는 유형 미확인 안내) 표시. 보일 사진이 없으면 null.
   * 공공누리 유형 확인 사진이 먼저이고, 없을 때만 유형 미확인 사진(국가유산, 내부 테스트 단계)을 쓴다.
   */
  thumbnail: FeaturePopupThumbnail | null;
  /** 소개문(평문). 없으면 null. */
  overview: string | null;
  /**
   * 사진 없이 소개문만 보일 때의 출처 줄(사진이 있으면 `thumbnail.attribution`을 쓴다). 둘 다 없으면 null.
   */
  attribution: string | null;
}

/**
 * 지도 마커 팝업(`FeaturePopupCard`)이 보일 사진·소개·출처를 고르는 **유일한** 자리(ADR-080).
 *
 * 팝업은 이 결과만 그린다 — 사진은 `thumbnail.fit`(contain, 크롭 금지)으로, 사진마다 출처 줄과 공공누리 유형
 * 링크(`licenseUrl`)를 곁에 붙인다. 국가유산 '유형 미확인' 사진(ADR-081)은 확인된 사진이 없을 때만 후보가 되고,
 * 공공누리 링크 대신 출처("국가유산청, www.khs.go.kr")와 "공공누리 유형 확인 중" 안내를 붙인다. 서버 설정으로
 * 꺼지면 목록이 비어 후보가 없다.
 */
export function featurePopupMedia(
  card: FeatureDetailCard | null | undefined,
  failedUrls: ReadonlySet<string>,
): FeaturePopupMedia {
  const introduction = cardIntroduction(card);
  const thumbnail =
    introductionThumbnail(introduction, failedUrls) ??
    unverifiedIntroductionThumbnail(introduction, failedUrls);
  const overview = introduction?.overview?.trim() || null;
  return {
    thumbnail,
    overview,
    attribution:
      !thumbnail && overview && introduction ? sourceAttributionLine(introduction) : null,
  };
}
