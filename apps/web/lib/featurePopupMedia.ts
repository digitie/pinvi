import {
  cardIntroduction,
  introductionThumbnail,
  sourceAttributionLine,
  type IntroductionThumbnail,
} from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';

export interface FeaturePopupMedia {
  /** 대표 사진 1장 + 반드시 함께 붙일 출처·공공누리 표시. 보일 사진이 없으면 null. */
  thumbnail: IntroductionThumbnail | null;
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
 * 링크(`licenseUrl`)를 곁에 붙인다. 표시 규칙이 다른 이미지 묶음(예: 국가유산 '유형 미확인' 이미지 — 출처
 * "국가유산청, www.khs.go.kr" 필수)을 팝업에도 보이려면 이 함수에서 후보를 이어 붙이고 같은
 * `IntroductionThumbnail` 모양(fit·attribution·licenseLabel/licenseUrl)으로 돌려준다.
 */
export function featurePopupMedia(
  card: FeatureDetailCard | null | undefined,
  failedUrls: ReadonlySet<string>,
): FeaturePopupMedia {
  const introduction = cardIntroduction(card);
  const thumbnail = introductionThumbnail(introduction, failedUrls);
  const overview = introduction?.overview?.trim() || null;
  return {
    thumbnail,
    overview,
    attribution:
      !thumbnail && overview && introduction ? sourceAttributionLine(introduction) : null,
  };
}
