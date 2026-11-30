/**
 * 장소 출처 소개(소개문·원본 이미지 갤러리·출처/공공누리) 공용 판정. 웹 `SourceIntroduction`·모바일
 * `SourceIntroduction`과 그것을 항목으로 두는 웹 `PlaceInfoPanel`·모바일 `PlaceSheet`이 같은 기준으로
 * "보여 줄 것이 있는지"를 정한다.
 */
import type {
  FeatureDetailCard,
  IntroductionProvider,
  SourceImage,
  SourceIntroduction,
  UnverifiedSourceImage,
  VisitGuide,
} from '@pinvi/schemas';

/** 이 길이 또는 줄 수를 넘는 소개문만 접어 두고 "더 보기"를 단다. */
const COLLAPSE_MIN_CHARS = 140;
const COLLAPSE_MIN_LINES = 4;

/** 원천별 이미지 허용 호스트(서버 `_IMAGE_HOST_SUFFIX`와 같다). 없는 원천은 이미지를 받지 않는다. */
const IMAGE_HOST_SUFFIX: Partial<Record<IntroductionProvider, string>> = {
  tourapi: '.visitkorea.or.kr',
};

/**
 * 공공누리 유형 미확인 이미지 허용 호스트 — 정확 일치(서버 `_UNVERIFIED_IMAGE_HOST`와 같다 — 국가유산, 내부
 * 테스트 단계, 실측 호스트 `www.khs.go.kr`). 없는 원천의 미확인 이미지는 받지 않는다.
 */
const UNVERIFIED_IMAGE_HOST: Partial<Record<IntroductionProvider, string>> = {
  krheritage: 'www.khs.go.kr',
};

/** 화면이 아는 원천 — 이 밖의 원천은 출처 표시 조건을 모르므로 블록을 보이지 않는다. */
const KNOWN_PROVIDERS: readonly string[] = [
  'tourapi',
  'krheritage',
  'datagokr_museum',
  'krforest_recreation_forest',
] satisfies IntroductionProvider[];

export function isKnownIntroductionProvider(provider: string): provider is IntroductionProvider {
  return KNOWN_PROVIDERS.includes(provider);
}
const KOGL_LICENSE_PREFIX = 'https://www.kogl.or.kr/';

export function introductionNeedsCollapse(text: string): boolean {
  return text.length > COLLAPSE_MIN_CHARS || text.split('\n').length > COLLAPSE_MIN_LINES;
}

function isHttpsOn(url: string, check: (u: URL) => boolean): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && check(parsed);
  } catch {
    return false;
  }
}

/** 이미지 원본 URL이 그 원천의 허용 호스트 https인지(서버도 같은 규칙으로 거른다 — 이중 확인). */
export function isIntroductionImageUrl(provider: string, url: string): boolean {
  const suffix = isKnownIntroductionProvider(provider) ? IMAGE_HOST_SUFFIX[provider] : undefined;
  return suffix !== undefined && isHttpsOn(url, (u) => u.hostname.endsWith(suffix));
}

/** TourAPI 이미지 호스트(`*.visitkorea.or.kr`) https인지. */
export function isTourapiImageUrl(url: string): boolean {
  return isIntroductionImageUrl('tourapi', url);
}

/** 공공누리 유형 설명 링크가 kogl.or.kr https인지. */
export function isKoglLicenseUrl(url: string | null | undefined): url is string {
  return url != null && url.startsWith(KOGL_LICENSE_PREFIX) && isHttpsOn(url, () => true);
}

/** 지금 보여 줄 이미지 — 허용 호스트이고 공공누리 링크가 맞고 불러오기에 실패하지 않은 것. */
export function visibleIntroductionImages(
  introduction: SourceIntroduction,
  failedUrls: ReadonlySet<string>,
): SourceImage[] {
  return introduction.images.filter(
    (image) =>
      isIntroductionImageUrl(introduction.provider, image.url) &&
      isKoglLicenseUrl(image.license_url) &&
      !failedUrls.has(image.url),
  );
}

/**
 * 출처 이미지(공공누리)를 그리는 규칙 — 장소 상세 갤러리·마커 팝업·목록 썸네일 등 **모든 표시 지점**이
 * 따른다(ADR-080).
 *
 * - 크롭 금지: 틀 안에 원본 비율 그대로(`contain`). `object-fit: cover`·`resizeMode="cover"`는 이미지
 *   일부를 잘라 보이므로 변경금지(제3·4유형)의 '변경'에 해당할 소지가 있고, 제0유형 약관도 "일부를 잘라
 *   이용한 사진저작물"을 저작인격권 침해 예로 든다 — 그래서 유형을 가리지 않고 모두 `contain`이다.
 * - 필터·오버레이 합성 금지: 이미지 위에 글자·배지·그라데이션·색 필터를 얹지 않는다(캡션은 이미지 밖).
 * - 표시 크기 축소(브라우저·OS가 원본을 작게 그리는 것)는 허용 — 원본 파일을 바꾸지 않는다. 서버·원천
 *   썸네일 재생성 사본은 쓰지 않는다(`url` 원본만).
 * - 공공누리 유형 링크(`license_label` → `license_url`)는 이미지마다, 출처 줄(`sourceAttributionLine`)은
 *   표시 지점마다 이미지와 함께 붙인다. 제0유형은 출처 표시 의무가 없지만 같은 모양으로 붙여 둔다.
 */
export const SOURCE_IMAGE_FIT = 'contain' as const;

/** 작은 표시 지점(마커 팝업·목록 썸네일)이 그릴 대표 이미지 1장과 반드시 함께 붙일 표시. */
export interface IntroductionThumbnail {
  image: SourceImage;
  /** `SOURCE_IMAGE_FIT` — 크롭하지 않는다. */
  fit: typeof SOURCE_IMAGE_FIT;
  /** 출처 줄("출처: 한국관광공사 …") — 이미지 곁에 함께 보인다. */
  attribution: string;
  /** 공공누리 유형 문구와 kogl.or.kr 링크 — 이미지 곁에 함께 보인다. */
  licenseLabel: string;
  licenseUrl: string;
}

/**
 * 대표 이미지 1장(보이는 이미지 중 첫 장) + 함께 붙일 출처·공공누리 표시. 보일 이미지가 없으면 null.
 * 마커 팝업·목록 썸네일은 이 값만 쓰고, 이미지를 그릴 때 출처·공공누리 링크를 빼지 않는다.
 */
export function introductionThumbnail(
  introduction: SourceIntroduction | null | undefined,
  failedUrls: ReadonlySet<string> = new Set(),
): IntroductionThumbnail | null {
  if (!introduction || !isKnownIntroductionProvider(introduction.provider)) return null;
  const image = visibleIntroductionImages(introduction, failedUrls)[0];
  if (!image) return null;
  return {
    image,
    fit: SOURCE_IMAGE_FIT,
    attribution: sourceAttributionLine(introduction),
    licenseLabel: image.license_label,
    licenseUrl: image.license_url,
  };
}

/** 유형 미확인 이미지 URL이 그 원천의 미확인 이미지 허용 호스트 https인지(서버와 같은 규칙 — 이중 확인). */
export function isUnverifiedIntroductionImageUrl(provider: string, url: string): boolean {
  const host = isKnownIntroductionProvider(provider) ? UNVERIFIED_IMAGE_HOST[provider] : undefined;
  return host !== undefined && isHttpsOn(url, (u) => u.hostname === host && !u.port);
}

/**
 * 지금 보여 줄 공공누리 유형 미확인 이미지 — 허용 호스트이고 출처·안내 문구가 있고 불러오기에 실패하지 않은 것.
 * 출처를 붙일 수 없는 이미지는 그리지 않는다.
 */
export function visibleUnverifiedImages(
  introduction: SourceIntroduction,
  failedUrls: ReadonlySet<string>,
): UnverifiedSourceImage[] {
  return (introduction.unverified_images ?? []).filter(
    (image) =>
      isUnverifiedIntroductionImageUrl(introduction.provider, image.url) &&
      image.attribution.trim().length > 0 &&
      image.notice.trim().length > 0 &&
      !failedUrls.has(image.url),
  );
}

/** 유형 미확인 이미지 캡션 — "출처: 국가유산청, www.khs.go.kr · 공공누리 유형 확인 중(내부 테스트용)". */
export function unverifiedImageCaption(image: UnverifiedSourceImage): string {
  return `출처: ${image.attribution} · ${image.notice}`;
}

/**
 * 작은 표시 지점(마커 팝업)이 그릴 공공누리 유형 **미확인** 대표 사진 1장과 반드시 함께 붙일 표시(국가유산,
 * 내부 테스트 단계 — ADR-081). 공공누리 링크 대신 `notice`("공공누리 유형 확인 중")를 붙인다.
 */
export interface UnverifiedIntroductionThumbnail {
  image: UnverifiedSourceImage;
  /** `SOURCE_IMAGE_FIT` — 크롭하지 않는다. */
  fit: typeof SOURCE_IMAGE_FIT;
  /** 출처 줄("출처: 국가유산청, www.khs.go.kr …") — 이미지 곁에 함께 보인다. */
  attribution: string;
  /** 유형 미확인 안내 — 이미지 곁에 함께 보인다. */
  notice: string;
}

/**
 * 보이는 유형 미확인 사진 중 첫 장 + 출처·안내. 없으면 null. 서버 설정
 * (`PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`)이 꺼지면 목록이 비어 늘 null이다.
 */
export function unverifiedIntroductionThumbnail(
  introduction: SourceIntroduction | null | undefined,
  failedUrls: ReadonlySet<string> = new Set(),
): UnverifiedIntroductionThumbnail | null {
  if (!introduction || !isKnownIntroductionProvider(introduction.provider)) return null;
  const image = visibleUnverifiedImages(introduction, failedUrls)[0];
  if (!image) return null;
  return {
    image,
    fit: SOURCE_IMAGE_FIT,
    attribution: `출처: ${image.attribution}`,
    notice: image.notice,
  };
}

/** 소개문 또는 보이는 이미지(유형 확인·미확인)가 하나라도 있으면 true — 없으면 블록·항목을 만들지 않는다. */
export function introductionHasContent(
  introduction: SourceIntroduction | null | undefined,
  failedUrls: ReadonlySet<string>,
): introduction is SourceIntroduction {
  if (!introduction) return false;
  return (
    Boolean(introduction.overview) ||
    visibleIntroductionImages(introduction, failedUrls).length > 0 ||
    visibleUnverifiedImages(introduction, failedUrls).length > 0
  );
}

/** 상세 카드의 출처 소개 — place·event(TourAPI 축제)만 가진다. 모르는 원천이면 null. */
export function cardIntroduction(
  card: FeatureDetailCard | null | undefined,
): SourceIntroduction | null {
  const introduction =
    card && (card.kind === 'place' || card.kind === 'event') ? card.introduction : null;
  return introduction && isKnownIntroductionProvider(introduction.provider) ? introduction : null;
}

/** 상세 카드의 이용 안내 — place·event만 가진다. 모르는 원천이면 null. */
export function cardVisitGuide(card: FeatureDetailCard | null | undefined): VisitGuide | null {
  const guide = card && (card.kind === 'place' || card.kind === 'event') ? card.visit_guide : null;
  return guide && isKnownIntroductionProvider(guide.provider) ? guide : null;
}

/** 출처 줄 — "출처: 한국관광공사" 또는 "출처: … · 기준일 2026-05-31". */
export function sourceAttributionLine(source: {
  attribution: string;
  reference_date: string | null;
}): string {
  return source.reference_date
    ? `출처: ${source.attribution} · 기준일 ${source.reference_date}`
    : `출처: ${source.attribution}`;
}
