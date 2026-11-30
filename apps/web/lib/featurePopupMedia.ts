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
   * 소개문의 출처 줄(+ 기준일) — 사진 곁 출처가 소개문의 출처를 이미 다 말하지 않을 때만: 사진이 없거나, 사진 출처가
   * 소개 출처와 다르거나(국가유산 소개문 + 관광사진 — ADR-085), 기준일이 있을 때. 소개문이 없으면 null.
   */
  attribution: string | null;
}

/**
 * 지도 마커 팝업(`FeaturePopupCard`)이 보일 사진·소개·출처를 고르는 **유일한** 자리(ADR-080).
 *
 * 팝업은 이 결과만 그린다 — 사진은 `thumbnail.fit`(contain, 크롭 금지)으로, 사진마다 그 사진의 출처표시(저작물명·
 * 작성자·기관·누리집 링크 — ADR-085)와 공공누리 유형 링크(`licenseUrl`)를 곁에 붙인다. 국가유산 '유형 미확인'
 * 사진(ADR-081)은 확인된 사진이 없을 때만 후보가 되고, 공공누리 링크 대신 출처("국가유산청, www.khs.go.kr")와
 * "공공누리 유형 확인 중" 안내를 붙인다. 서버 설정으로 꺼지면 목록이 비어 후보가 없다.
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
  const photoSource = !thumbnail
    ? null
    : isUnverifiedPopupThumbnail(thumbnail)
      ? thumbnail.image.attribution.trim()
      : thumbnail.credit.organization;
  // 사진 출처(기관)가 소개 출처와 같고 기준일도 없으면 사진 곁 줄 하나로 충분하다(같은 출처를 두 번 적지 않는다).
  const sameSource = photoSource === introduction?.attribution && !introduction?.reference_date;
  return {
    thumbnail,
    overview,
    attribution:
      overview && introduction && !sameSource ? sourceAttributionLine(introduction) : null,
  };
}
