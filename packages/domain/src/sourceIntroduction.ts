/**
 * 장소 출처 소개(소개문·원본 이미지 갤러리·출처/공공누리) 공용 판정. 웹 `SourceIntroduction`·모바일
 * `SourceIntroduction`과 그것을 항목으로 두는 웹 `PlaceInfoPanel`·모바일 `PlaceSheet`이 같은 기준으로
 * "보여 줄 것이 있는지"를 정한다.
 */
import type {
  FeatureDetailCard,
  IntroductionProvider,
  IntroductionSupplement,
  SourceImage,
  SourceIntroduction,
  UnverifiedSourceImage,
  VisitGuide,
} from '@pinvi/schemas';

/** 이 길이 또는 줄 수를 넘는 소개문만 접어 두고 "더 보기"를 단다. */
const COLLAPSE_MIN_CHARS = 140;
const COLLAPSE_MIN_LINES = 4;

/**
 * 공공누리 유형 확인 이미지의 허용 호스트 — 한국관광공사 이미지 서버(서버 `KTO_IMAGE_HOST_SUFFIX`와 같다, 실측
 * `tong.visitkorea.or.kr`). 원천(`provider`)이 아니라 이미지 출처로 거른다 — 관광사진은 국가유산·박물관·휴양림 장소의
 * 원천 이미지 뒤에도 붙는다(Map ADR-130 결정 8, PinVi ADR-085). 앞 점 포함 접미사라 비슷한 이름의 남의 호스트는 맞지 않는다.
 */
const KTO_IMAGE_HOST_SUFFIX = '.visitkorea.or.kr';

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
  'tourapi_photo_gallery',
  'gocamping',
  'mof_beach',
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

/**
 * 아는 원천의 이미지 원본 URL이 한국관광공사 이미지 서버 https인지(서버도 같은 규칙으로 거른다 — 이중 확인).
 * 원천은 출처 표시 조건을 아는지만 본다 — 호스트는 원천과 상관없이 같다(관광사진은 국가유산 장소에도 붙는다).
 */
export function isIntroductionImageUrl(provider: string, url: string): boolean {
  return isKnownIntroductionProvider(provider) && isTourapiImageUrl(url);
}

/** 한국관광공사 이미지 호스트(`*.visitkorea.or.kr`) https인지. */
export function isTourapiImageUrl(url: string): boolean {
  return isHttpsOn(url, (u) => u.hostname.endsWith(KTO_IMAGE_HOST_SUFFIX));
}

/**
 * 이미지 1장의 출처 — "한국관광공사 (촬영자)" 등. 이미지마다 출처가 다를 수 있다(국가유산 소개문 + 관광사진).
 * 이미지 출처가 없는 옛 서버 응답이면 TourAPI 장소일 때만 소개 출처(한국관광공사)를 쓴다 — 그때 이미지는 TourAPI
 * 장소에만 있었다. 다른 원천에서 출처 없는 이미지는 누구의 사진인지 모르므로 null(그리지 않는다, fail-closed).
 */
export function imageAttribution(
  image: Pick<SourceImage, 'attribution'>,
  introduction: Pick<SourceIntroduction, 'attribution' | 'provider'>,
): string | null {
  const own = image.attribution?.trim();
  if (own) return own;
  return introduction.provider === 'tourapi' ? introduction.attribution : null;
}

/** 이미지 1장의 출처 줄 — "출처: 한국관광공사 (촬영자)". 보이는 이미지(`visibleIntroductionImages`)에만 쓴다. */
export function imageAttributionLine(
  image: Pick<SourceImage, 'attribution'>,
  introduction: Pick<SourceIntroduction, 'attribution' | 'provider'>,
): string {
  return `출처: ${imageAttribution(image, introduction) ?? introduction.attribution}`;
}

/**
 * 소개 블록 아래 출처 줄 — **소개문의** 출처다(이미지 출처는 이미지마다 따로 붙는다). 소개문이 없으면 null: 관광사진만
 * 있는 장소나 국가유산 장소에 관광사진만 보일 때 소개 출처(국가유산청 등)를 붙이면 보이는 것과 출처가 어긋난다.
 */
export function introductionOverviewAttribution(introduction: SourceIntroduction): string | null {
  return introduction.overview ? sourceAttributionLine(introduction) : null;
}

/** 공공누리 유형 설명 링크가 kogl.or.kr https인지. */
export function isKoglLicenseUrl(url: string | null | undefined): url is string {
  return url != null && url.startsWith(KOGL_LICENSE_PREFIX) && isHttpsOn(url, () => true);
}

/**
 * 지금 보여 줄 이미지 — 허용 호스트이고 공공누리 링크가 맞고 출처를 붙일 수 있고 불러오기에 실패하지 않은 것.
 */
export function visibleIntroductionImages(
  introduction: SourceIntroduction,
  failedUrls: ReadonlySet<string>,
): SourceImage[] {
  return introduction.images.filter(
    (image) =>
      isIntroductionImageUrl(introduction.provider, image.url) &&
      isKoglLicenseUrl(image.license_url) &&
      imageAttribution(image, introduction) !== null &&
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
  const own = imageAttribution(image, introduction);
  return {
    image,
    fit: SOURCE_IMAGE_FIT,
    // 그 이미지의 출처(관광사진이면 촬영자까지) — 소개 출처와 다르면 소개 출처를 쓰지 않는다(ADR-085). 같은
    // 출처(TourAPI 장소의 TourAPI 사진)면 기준일까지 붙인 소개 출처 줄 하나로 둔다.
    attribution:
      own === introduction.attribution
        ? sourceAttributionLine(introduction)
        : imageAttributionLine(image, introduction),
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

/** 휴장 배지 글자(웹·모바일 공용) — 원천(고캠핑) 운영 상태 "휴장"의 화면 표시(ADR-085). */
export const TEMPORARILY_CLOSED_LABEL = '현재 휴장';

/**
 * 원천이 "휴장"이라고 밝힌 장소인지(서버 `operating_status == 'temporarily_closed'`) — place만. 모르는 값·필드
 * 없음(옛 서버·옛 캐시)은 false다(추측하지 않는다).
 */
export function cardTemporarilyClosed(card: FeatureDetailCard | null | undefined): boolean {
  if (!card || card.kind !== 'place') return false;
  // 스키마를 거치지 않은 카드(옛 캐시·테스트 mock)에는 필드가 없을 수 있다.
  const status: string | null | undefined = card.operating_status;
  return status === 'temporarily_closed';
}

// ── 보조 소개(위키백과, Map ADR-131 · PinVi ADR-082) ─────────────────────────

const WIKIPEDIA_HOST = 'ko.wikipedia.org';
const CC_LICENSE_HOST = 'creativecommons.org';
const CC_BY_SA_4_0_PATH = '/licenses/by-sa/4.0/';
const OLDID_RE = /^[1-9][0-9]{0,18}$/;

/**
 * 위키백과 칸 제목(웹·모바일 공용) — 원천 소개와 구분하고, 문서 전체가 아니라 도입부 발췌임을 보인다(CC BY-SA 변경
 * 표시 — 출처 문구 `attribution`의 "문서 도입부 발췌(평문)"와 같은 뜻).
 */
export const WIKIPEDIA_EXCERPT_LABEL = '위키백과 · 도입부 발췌';

/** 위키백과 문서·판 링크가 `https://ko.wikipedia.org/…`인지(서버도 같은 규칙으로 거른다 — 이중 확인). */
export function isWikipediaUrl(url: string | null | undefined): url is string {
  return url != null && isHttpsOn(url, (u) => u.hostname === WIKIPEDIA_HOST && !u.port);
}

/**
 * 보여 주는 판 영구 링크(`https://ko.wikipedia.org/…?oldid=<양의 정수>`)인지 — 출처 링크는 이 판으로 건다(최신판
 * 문서 링크는 지금 보이는 글과 다를 수 있다). 서버도 같은 규칙으로 거른다(이중 확인).
 */
export function isWikipediaRevisionUrl(url: string | null | undefined): url is string {
  return (
    url != null &&
    isHttpsOn(url, (u) => {
      const oldids = u.searchParams.getAll('oldid');
      return u.hostname === WIKIPEDIA_HOST && !u.port && oldids.length === 1 && OLDID_RE.test(oldids[0]!);
    })
  );
}

/** CC BY-SA 4.0 라이선스 링크가 `https://creativecommons.org/licenses/by-sa/4.0/…`인지. */
export function isCcBySa40LicenseUrl(url: string | null | undefined): url is string {
  return (
    url != null &&
    isHttpsOn(
      url,
      (u) => u.hostname === CC_LICENSE_HOST && !u.port && u.pathname.startsWith(CC_BY_SA_4_0_PATH),
    )
  );
}

/**
 * 보일 수 있는 위키백과 보조 소개인지 — 아는 원천('wikipedia')·아는 라이선스('cc_by_sa_4_0')이고 본문·출처
 * 문구가 비지 않았고 문서·판(영구 링크)·라이선스 링크가 모두 맞을 때만. 하나라도 어긋나면 보이지 않는다
 * (fail-closed — CC BY-SA 출처·라이선스 표시 없이 본문만 보일 수는 없다).
 */
export function isShowableWikipedia(supplement: IntroductionSupplement): boolean {
  return (
    supplement.source === 'wikipedia' &&
    supplement.license_kind === 'cc_by_sa_4_0' &&
    supplement.description.trim().length > 0 &&
    supplement.attribution.trim().length > 0 &&
    supplement.license_label.trim().length > 0 &&
    isWikipediaUrl(supplement.source_url) &&
    isWikipediaRevisionUrl(supplement.revision_url) &&
    isCcBySa40LicenseUrl(supplement.license_url)
  );
}

/** 상세 카드의 위키백과 보조 소개 — place만 가진다. 보일 것이 없으면 null. */
export function cardWikipedia(
  card: FeatureDetailCard | null | undefined,
): IntroductionSupplement | null {
  if (!card || card.kind !== 'place') return null;
  // 스키마를 거치지 않은 카드(옛 캐시·테스트 mock)에는 필드가 없을 수 있다.
  const supplements: readonly IntroductionSupplement[] = card.introduction_supplements ?? [];
  return supplements.find(isShowableWikipedia) ?? null;
}

/**
 * 위키백과 칸을 어디에 둘지(ADR-082 · Map ADR-131 표시 규칙).
 *
 * - 원천 소개문(`introduction.overview` — TourAPI·국가유산청 등)이 있으면 그것이 소개다 → 위키백과는 별도
 *   "위키백과" 칸(`'separate'`). 두 글을 한 문단으로 합치지 않는다.
 * - 원천 소개문이 없으면 위키백과를 소개 자리에 둔다(`'intro'`) — 원천 이미지가 있으면 그 아래.
 * - 위키백과가 없으면 null.
 */
export function wikipediaPlacement(
  introduction: SourceIntroduction | null | undefined,
  wikipedia: IntroductionSupplement | null | undefined,
): 'intro' | 'separate' | null {
  if (!wikipedia) return null;
  return introduction?.overview ? 'separate' : 'intro';
}

/** 장소 정보 패널·시트의 소개 항목 구성 — 원천 소개와 위키백과를 어느 항목에 둘지 한 번에 정한다. */
export interface IntroductionLayout {
  /** `소개` 항목을 만들지(원천 소개가 보이거나 위키백과가 소개 자리일 때). */
  about: boolean;
  /** `소개` 항목 안에 원천 소개를 그릴지(`introductionHasContent`). */
  sourceInAbout: boolean;
  /** `소개` 항목 안(원천 이미지 아래)에 그릴 위키백과 — 원천 소개문이 없을 때만. */
  wikipediaInAbout: IntroductionSupplement | null;
  /** 별도 `위키백과` 항목에 그릴 위키백과 — 원천 소개문이 있을 때만. */
  wikipediaSeparate: IntroductionSupplement | null;
}

export function introductionLayout(
  introduction: SourceIntroduction | null | undefined,
  wikipedia: IntroductionSupplement | null | undefined,
  failedUrls: ReadonlySet<string>,
): IntroductionLayout {
  const placement = wikipediaPlacement(introduction, wikipedia);
  const sourceInAbout = introductionHasContent(introduction, failedUrls);
  const wikipediaInAbout = placement === 'intro' ? (wikipedia ?? null) : null;
  return {
    about: sourceInAbout || wikipediaInAbout !== null,
    sourceInAbout,
    wikipediaInAbout,
    wikipediaSeparate: placement === 'separate' ? (wikipedia ?? null) : null,
  };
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
