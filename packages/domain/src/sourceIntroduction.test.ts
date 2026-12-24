import { describe, expect, it } from 'vitest';
import type {
  FeatureDetailCard,
  IntroductionSupplement,
  SourceImage,
  SourceIntroduction,
} from '@pinvi/schemas';
import {
  SOURCE_IMAGE_FIT,
  cardIntroduction,
  cardOperationUnconfirmed,
  cardTemporarilyClosed,
  cardWikipedia,
  KTO_SOURCE_SITES,
  closureAsOfLabel,
  imageCredit,
  imageCreditText,
  moreImagesLabel,
  introductionOverviewAttribution,
  introductionThumbnail,
  introductionHasContent,
  introductionLayout,
  introductionNeedsCollapse,
  isIntroductionImageUrl,
  isKnownIntroductionProvider,
  isKoglLicenseUrl,
  isCcBySa40LicenseUrl,
  isShowableWikipedia,
  isTourapiImageUrl,
  isUnverifiedIntroductionImageUrl,
  isWikipediaRevisionUrl,
  isWikipediaUrl,
  sourceAttributionLine,
  unverifiedImageCaption,
  unverifiedIntroductionThumbnail,
  visibleIntroductionImages,
  visibleUnverifiedImages,
  WIKIPEDIA_EXCERPT_LABEL,
  wikipediaPlacement,
} from './sourceIntroduction';

const IMAGE = 'https://tong.visitkorea.or.kr/cms/resource/a.jpg';

function image(over: Partial<SourceImage> = {}): SourceImage {
  return {
    url: IMAGE,
    alt: 'a',
    kogl_type: 3,
    no_derivatives: true,
    license_label: '공공누리 제3유형: 출처표시 + 변경금지',
    license_url: 'https://www.kogl.or.kr/info/licenseType3.do',
    ...over,
  };
}

function intro(over: Partial<SourceIntroduction> = {}): SourceIntroduction {
  return {
    provider: 'tourapi',
    attribution: '한국관광공사',
    reference_date: null,
    overview: null,
    images: [image()],
    kogl_type: null,
    license_label: null,
    license_url: null,
    ...over,
  };
}

const GALLERY = 'https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg';
const cp = (code: number) => String.fromCodePoint(code);

/**
 * 리뷰 B1·B2 재현(`revPV2/probe_url.mjs`) — 서버 `test_image_host_is_kto_image_server_only`와 같은 표. 화면은 https만
 * 받으므로(서버가 http를 같은 주소 https로 올려 보낸다) http 입력은 모두 거부가 맞다.
 */
const IMAGE_URL_CASES: [string, boolean][] = [
  [GALLERY, true],
  [IMAGE, true],
  ['https://TONG.VISITKOREA.OR.KR/x.jpg', true],
  // 서버는 포트를 지워 보낸다 — 화면은 포트 표기 자체를 받지 않는다(기본 포트도).
  ['https://tong.visitkorea.or.kr:443/x.jpg', false],
  ['http://tong.visitkorea.or.kr/a.jpg', false],
  ['https://evil.example/a.jpg', false],
  ['https://visitkorea.or.kr.evil.example/a.jpg', false],
  ['https://evil.visitkorea.or.kr.attacker.com/x.jpg', false],
  ['https://u:p@tong.visitkorea.or.kr/a.jpg', false],
  ['https://evil.com@tong.visitkorea.or.kr/x.jpg', false],
  ['https://evilvisitkorea.or.kr/x.jpg', false],
  ['https://evil.com\\.visitkorea.or.kr/x.jpg', false],
  ['https://tong.visitkorea.or.kr\\x.jpg', false],
  ['https://evil.com%5c.visitkorea.or.kr/x.jpg', false],
  ['https://evil.com%2f.visitkorea.or.kr/x.jpg', false],
  ['https://tong%2evisitkorea.or.kr/x.jpg', false],
  [`https://evil.com${cp(0xff0f)}.visitkorea.or.kr/x.jpg`, false],
  [`https://evil.com${cp(0x3002)}visitkorea.or.kr/x.jpg`, false],
  [`https://${cp(0x0442)}ong.visitkorea.or.kr/x.jpg`, false],
  [`https://evil.com${cp(0x200b)}.visitkorea.or.kr/x.jpg`, false],
  [`https://tong.visitkorea.or.kr${cp(0x200b)}/x.jpg`, false],
  [`https://evil.com${cp(0)}.visitkorea.or.kr/x.jpg`, false],
  ['https://.visitkorea.or.kr/x.jpg', false],
  ['https://tong.visitkorea.or.kr:8443/x.jpg', false],
  ['https://tong.visitkorea.or.kr./x.jpg', false],
  ['https://korean.visitkorea.or.kr/x.jpg', false],
  ['https://tong.visitkorea.or.kr/a b.jpg', false],
  ['https://tong.visitkorea.or.kr/a\tb.jpg', false],
  ['//tong.visitkorea.or.kr/x.jpg', false],
  ['javascript:alert(1)', false],
  ['not a url', false],
];

describe('sourceIntroduction', () => {
  it.each(IMAGE_URL_CASES)(
    '이미지 URL %j → %s (한국관광공사 이미지 서버 https·포트 없음·정확 일치)',
    (url, ok) => {
      expect(isTourapiImageUrl(url)).toBe(ok);
    },
  );

  it('공공누리 유형 미확인 이미지는 국가유산 www.khs.go.kr https만, 출처·안내가 있을 때만 보인다', () => {
    const khs = 'https://www.khs.go.kr/unisearch/images/national_treasure/2685609.jpg';
    const unverified = {
      url: khs,
      alt: '봄 숭례문(2015)',
      attribution: '국가유산청, www.khs.go.kr',
      notice: '공공누리 유형 확인 중(내부 테스트용)',
      source_license_code: 'B/F',
      no_derivatives: true as const,
    };
    const heritage = intro({
      provider: 'krheritage',
      images: [],
      unverified_images: [
        unverified,
        { ...unverified, url: 'https://evil.example/a.jpg' },
        { ...unverified, url: 'http://www.khs.go.kr/a.jpg' },
        { ...unverified, url: 'https://img.khs.go.kr/a.jpg' },
        { ...unverified, url: 'https://www.khs.go.kr:8443/a.jpg' },
        { ...unverified, url: 'https://www.khs.go.kr\\@evil.com/a.jpg' },
        { ...unverified, url: 'https://www.khs.go.kr/b.jpg', attribution: ' ' },
      ],
    });
    expect(isUnverifiedIntroductionImageUrl('krheritage', khs)).toBe(true);
    expect(isUnverifiedIntroductionImageUrl('tourapi', IMAGE)).toBe(false);
    expect(visibleUnverifiedImages(heritage, new Set())).toEqual([unverified]);
    expect(visibleUnverifiedImages(heritage, new Set([khs]))).toEqual([]);
    expect(unverifiedIntroductionThumbnail(heritage)).toEqual({
      image: unverified,
      fit: 'contain',
      attribution: '출처: 국가유산청, www.khs.go.kr',
      notice: '공공누리 유형 확인 중(내부 테스트용)',
    });
    expect(unverifiedIntroductionThumbnail(heritage, new Set([khs]))).toBeNull();
    expect(unverifiedImageCaption(unverified)).toBe(
      '출처: 국가유산청, www.khs.go.kr · 공공누리 유형 확인 중(내부 테스트용)',
    );
    // 소개문이 없어도 미확인 이미지만으로 항목이 생긴다. 필드가 없는 옛 응답은 없는 것으로 본다.
    expect(introductionHasContent(heritage, new Set())).toBe(true);
    expect(introductionHasContent(intro({ provider: 'krheritage', images: [] }), new Set())).toBe(
      false,
    );
    // TourAPI 응답에 같은 키가 와도 받지 않는다(허용 원천이 아니다).
    expect(
      visibleUnverifiedImages(
        intro({ unverified_images: [{ ...unverified, url: IMAGE }] }),
        new Set(),
      ),
    ).toEqual([]);
  });

  it('유형 확인 이미지는 원천이 아니라 이미지 출처로 거른다 — 한국관광공사 이미지 서버만(ADR-085)', () => {
    // 국가유산 이미지 서버는 유형 확인 이미지로 받지 않는다(유형 미확인 목록은 따로).
    expect(isIntroductionImageUrl('krheritage', 'https://www.khs.go.kr/a.jpg')).toBe(false);
    // 관광사진은 국가유산·박물관·휴양림 장소에도 붙는다 — 아는 원천이면 같은 호스트 규칙이다.
    for (const provider of [
      'krheritage',
      'datagokr_museum',
      'krforest_recreation_forest',
      'tourapi_photo_gallery',
    ]) {
      expect(isIntroductionImageUrl(provider, IMAGE)).toBe(true);
    }
    // 모르는 원천은 출처 표시 조건을 몰라 받지 않는다.
    expect(isIntroductionImageUrl('new_source', IMAGE)).toBe(false);
    const gallery = image({ url: GALLERY, attribution: '한국관광공사', author: '김지호' });
    const heritage = intro({
      provider: 'krheritage',
      overview: '설명',
      images: [image({ url: 'https://www.khs.go.kr/a.jpg', attribution: '한국관광공사' }), gallery],
    });
    expect(visibleIntroductionImages(heritage, new Set())).toEqual([gallery]);
  });

  it('이미지 출처표시 — 저작물명(작성자)·기관·누리집(관광사진 포토코리아, TourAPI 대한민국 구석구석)', () => {
    const gallery = image({
      url: GALLERY,
      title: '근정전',
      author: '김지호',
      attribution: '한국관광공사',
    });
    const heritage = intro({ provider: 'krheritage', attribution: '국가유산청, www.khs.go.kr' });
    const credit = imageCredit(gallery, heritage);
    expect(credit).toEqual({
      work: "'근정전'(작성자: 김지호)",
      organization: '한국관광공사',
      site: KTO_SOURCE_SITES.photo,
    });
    expect(imageCreditText(credit!)).toBe(
      "'근정전'(작성자: 김지호) · 출처: 한국관광공사, 포토코리아",
    );
    expect(KTO_SOURCE_SITES.photo.url).toBe('https://phoko.visitkorea.or.kr/');
    // 제목만·작성자만·둘 다 없음(지어내지 않는다).
    expect(imageCredit({ ...gallery, author: null }, heritage)?.work).toBe("'근정전'");
    expect(imageCredit({ ...gallery, title: undefined }, heritage)?.work).toBe('작성자: 김지호');
    const tour = imageCredit(image({ attribution: '한국관광공사' }), heritage);
    expect(tour).toEqual({ work: null, organization: '한국관광공사', site: KTO_SOURCE_SITES.tour });
    expect(KTO_SOURCE_SITES.tour.url).toBe('https://korean.visitkorea.or.kr/');
    // 제어·서식 문자는 지우고 너무 긴 값은 버린다.
    expect(
      imageCredit({ ...gallery, author: `김${cp(0x200b)}지호${cp(0x202e)}` }, heritage)?.work,
    ).toBe("'근정전'(작성자: 김지호)");
    expect(imageCredit({ ...gallery, title: '가'.repeat(201), author: null }, heritage)?.work).toBe(
      null,
    );
  });

  it('이미지 출처 기관은 서버와 같은 꼴만 — "한국관광공사"가 아니면 그리지 않는다(리뷰 B3)', () => {
    const heritage = intro({
      provider: 'krheritage',
      attribution: '국가유산청, www.khs.go.kr',
      images: [
        image({ url: GALLERY, attribution: '한국관광공사', author: '김지호' }),
        image({ url: `${GALLERY}?2`, attribution: '국가유산청' }),
        image({ url: `${GALLERY}?3`, attribution: '한국관광공사 (김지호)' }),
        image({ url: `${GALLERY}?4`, attribution: '  ' }),
        image({ url: `${GALLERY}?5` }),
      ],
    });
    expect(visibleIntroductionImages(heritage, new Set()).map((i) => i.url)).toEqual([GALLERY]);
    // 옛 서버 응답(이미지 출처 없음) — 그때 이미지는 TourAPI 장소에만 있었고 출처는 한국관광공사.
    expect(imageCredit(image(), intro())?.organization).toBe('한국관광공사');
    expect(imageCredit(image(), heritage)).toBeNull();
    // 썸네일(마커 팝업)도 그 이미지의 출처표시를 붙인다 — 국가유산 출처가 관광사진에 붙지 않게.
    const thumbnail = introductionThumbnail(heritage);
    expect(thumbnail?.attribution).toBe('출처: 한국관광공사');
    expect(thumbnail?.credit.work).toBe('작성자: 김지호');
  });

  it('10장 상한으로 싣지 못한 사진이 있으면 "사진 N장 더 있음"', () => {
    expect(moreImagesLabel(intro({ images_omitted: 15 }))).toBe('사진 15장 더 있음');
    expect(moreImagesLabel(intro({ images_omitted: 0 }))).toBeNull();
    expect(moreImagesLabel(intro())).toBeNull();
  });

  it('소개 블록 아래 출처 줄은 소개문이 있을 때만(이미지만 있으면 이미지마다의 출처로 충분하다)', () => {
    expect(
      introductionOverviewAttribution(intro({ overview: '설명', reference_date: '2026-11-01' })),
    ).toBe('출처: 한국관광공사 · 기준일 2026-11-01');
    expect(introductionOverviewAttribution(intro({ overview: null }))).toBeNull();
  });

  it('2차 원천(관광사진·고캠핑·해수욕장)을 아는 원천으로 보인다', () => {
    for (const provider of ['tourapi_photo_gallery', 'gocamping', 'mof_beach']) {
      expect(isKnownIntroductionProvider(provider)).toBe(true);
    }
    expect(isKnownIntroductionProvider('durunubi')).toBe(false);
  });

  it('공공누리 링크는 kogl.or.kr https만 받는다', () => {
    expect(isKoglLicenseUrl('https://www.kogl.or.kr/info/licenseType1.do')).toBe(true);
    expect(isKoglLicenseUrl('https://www.kogl.or.kr.evil.example/')).toBe(false);
    expect(isKoglLicenseUrl('intent://x')).toBe(false);
    expect(isKoglLicenseUrl(null)).toBe(false);
  });

  it('깨진 이미지·허용 밖 이미지·공공누리 링크가 이상한 이미지는 보이는 이미지에서 빠진다', () => {
    const data = intro({
      images: [
        image(),
        image({ url: 'https://evil.example/b.jpg' }),
        image({ url: 'https://tong.visitkorea.or.kr/c.jpg', license_url: 'https://evil.example' }),
      ],
    });
    expect(visibleIntroductionImages(data, new Set()).map((i) => i.url)).toEqual([IMAGE]);
    expect(visibleIntroductionImages(data, new Set([IMAGE]))).toEqual([]);
  });

  it('소개문도 보이는 이미지도 없으면 내용이 없다', () => {
    expect(introductionHasContent(null, new Set())).toBe(false);
    expect(introductionHasContent(intro(), new Set())).toBe(true);
    expect(introductionHasContent(intro(), new Set([IMAGE]))).toBe(false);
    expect(introductionHasContent(intro({ overview: '소개' }), new Set([IMAGE]))).toBe(true);
  });

  it('길거나 줄이 많은 소개문만 접는다', () => {
    expect(introductionNeedsCollapse('짧다')).toBe(false);
    expect(introductionNeedsCollapse('가'.repeat(141))).toBe(true);
    expect(introductionNeedsCollapse('1\n2\n3\n4\n5')).toBe(true);
  });

  it('출처 줄은 기준일이 있으면 함께 적는다', () => {
    expect(sourceAttributionLine({ attribution: '한국관광공사', reference_date: null })).toBe(
      '출처: 한국관광공사',
    );
    expect(sourceAttributionLine({ attribution: 'X', reference_date: '2026-05-31' })).toBe(
      '출처: X · 기준일 2026-05-31',
    );
  });

  it('place·event 카드만 출처 소개를 준다', () => {
    const base = {
      feature_id: 'f',
      name: 'n',
      coord: null,
      category: null,
      category_label: null,
      address_line: null,
      marker_color: 'P-13',
      marker_icon: 'marker',
      homepage_url: null,
      enrichment: [],
      degraded_providers: [],
      containing_areas: [],
    };
    const event = {
      ...base,
      kind: 'event',
      start_date: null,
      end_date: null,
      venue: null,
      introduction: intro({ overview: '축제' }),
      visit_guide: null,
    } satisfies FeatureDetailCard;
    expect(cardIntroduction(event)?.overview).toBe('축제');
    expect(
      cardIntroduction({ ...base, kind: 'notice', body: null, start_date: null, end_date: null }),
    ).toBeNull();
    expect(cardIntroduction(null)).toBeNull();
    // 모르는 원천은 보이지 않는다(출처 표시 조건을 모른다).
    expect(
      cardIntroduction({ ...event, introduction: intro({ provider: 'new_source' }) }),
    ).toBeNull();
  });

  it('출처 이미지는 유형과 상관없이 크롭하지 않는다(contain) — 모든 표시 지점 공용 규칙', () => {
    expect(SOURCE_IMAGE_FIT).toBe('contain');
  });

  it('썸네일은 보이는 첫 이미지 + 출처 줄 + 그 이미지의 공공누리 링크를 함께 준다', () => {
    const type4 = image({
      url: 'https://tong.visitkorea.or.kr/cms/4.jpg',
      kogl_type: 4,
      license_label: '공공누리 제4유형: 출처표시 + 상업적 이용금지 + 변경금지',
      license_url: 'https://www.kogl.or.kr/info/licenseType4.do',
    });
    const source = intro({ reference_date: '2026-11-01', images: [image(), type4] });
    expect(introductionThumbnail(source)).toEqual({
      image: image(),
      fit: 'contain',
      // 사진의 출처(기관) — 기준일은 소개문 출처 줄이 맡는다. 출처표시 묶음(누리집 링크)을 함께 준다.
      attribution: '출처: 한국관광공사',
      credit: { work: null, organization: '한국관광공사', site: KTO_SOURCE_SITES.tour },
      licenseLabel: '공공누리 제3유형: 출처표시 + 변경금지',
      licenseUrl: 'https://www.kogl.or.kr/info/licenseType3.do',
    });
    // 첫 장이 깨지면 다음 장 — 공공누리 표시도 그 이미지 것으로 바뀐다.
    const next = introductionThumbnail(source, new Set([IMAGE]));
    expect(next?.image.kogl_type).toBe(4);
    expect(next?.licenseUrl).toBe('https://www.kogl.or.kr/info/licenseType4.do');
  });

  it('휴장 배지는 place의 operating_status가 temporarily_closed일 때만(모르는 값·필드 없음은 아님)', () => {
    const place = {
      kind: 'place',
      feature_id: 'f',
      name: '솔바람 캠핑장',
      coord: null,
      category: null,
      category_label: null,
      address_line: null,
      marker_color: 'P-06',
      marker_icon: 'campsite',
      homepage_url: null,
      enrichment: [],
      degraded_providers: [],
      containing_areas: [],
      phone: null,
      business_hours: null,
      introduction: null,
      visit_guide: null,
      introduction_supplements: [],
    } satisfies FeatureDetailCard;
    expect(cardTemporarilyClosed({ ...place, operating_status: 'temporarily_closed' })).toBe(true);
    expect(cardTemporarilyClosed({ ...place, operating_status: 'operating' })).toBe(false);
    expect(cardTemporarilyClosed({ ...place, operating_status: 'closed_forever' })).toBe(false);
    expect(cardTemporarilyClosed({ ...place, operating_status: null })).toBe(false);
    expect(cardTemporarilyClosed(place)).toBe(false);
    // 유가 자료에 오래 없는 주유소 — true일 때만(옛 서버는 필드가 없다).
    expect(cardOperationUnconfirmed({ ...place, operation_unconfirmed: true })).toBe(true);
    expect(cardOperationUnconfirmed({ ...place, operation_unconfirmed: false })).toBe(false);
    expect(cardOperationUnconfirmed(place)).toBe(false);
    expect(cardOperationUnconfirmed(null)).toBe(false);
    // 배지 기준일(Map이 기록한 날) — 휴장일 때만, 날을 모르면 없다.
    expect(
      closureAsOfLabel({
        ...place,
        operating_status: 'temporarily_closed',
        operating_status_as_of: '2026-11-21',
      }),
    ).toBe('2026-11-21 기준');
    expect(closureAsOfLabel({ ...place, operating_status: 'temporarily_closed' })).toBeNull();
    expect(
      closureAsOfLabel({
        ...place,
        operating_status: 'operating',
        operating_status_as_of: '2026-11-21',
      }),
    ).toBeNull();
    expect(cardTemporarilyClosed(null)).toBe(false);
  });

  it('썸네일 — 보일 이미지가 없거나 모르는 원천·잘못된 공공누리 링크면 null', () => {
    expect(introductionThumbnail(null)).toBeNull();
    expect(introductionThumbnail(intro({ images: [] }))).toBeNull();
    expect(introductionThumbnail(intro({ provider: 'new_source' }))).toBeNull();
    expect(
      introductionThumbnail(intro({ images: [image({ license_url: 'https://evil.example/' })] })),
    ).toBeNull();
  });
});

const WIKI_ARTICLE = 'https://ko.wikipedia.org/wiki/%EC%88%AD%EB%A1%80%EB%AC%B8';

function wiki(over: Partial<IntroductionSupplement> = {}): IntroductionSupplement {
  return {
    source: 'wikipedia',
    title: '숭례문',
    description: '숭례문은 서울의 성곽 남쪽 정문이다.',
    truncated: false,
    attribution: "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
    source_url: WIKI_ARTICLE,
    revision_url: 'https://ko.wikipedia.org/w/index.php?oldid=38000000',
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
    ...over,
  };
}

describe('위키백과 보조 소개(ADR-082)', () => {
  const place = (supplements: IntroductionSupplement[]) =>
    ({
      kind: 'place',
      feature_id: 'f',
      name: '숭례문',
      coord: null,
      category: null,
      category_label: null,
      address_line: null,
      marker_color: 'P-13',
      marker_icon: 'marker',
      homepage_url: null,
      enrichment: [],
      degraded_providers: [],
      containing_areas: [],
      phone: null,
      business_hours: null,
      introduction: null,
      visit_guide: null,
      introduction_supplements: supplements,
    }) satisfies FeatureDetailCard;

  it('문서·판 링크는 ko.wikipedia.org https만, 라이선스 링크는 CC BY-SA 4.0만 받는다', () => {
    expect(isWikipediaUrl(WIKI_ARTICLE)).toBe(true);
    expect(isWikipediaUrl('http://ko.wikipedia.org/wiki/a')).toBe(false);
    expect(isWikipediaUrl('https://en.wikipedia.org/wiki/a')).toBe(false);
    expect(isWikipediaUrl('https://ko.wikipedia.org.evil.example/wiki/a')).toBe(false);
    expect(isWikipediaUrl('https://u:p@ko.wikipedia.org/wiki/a')).toBe(false);
    expect(isWikipediaUrl('javascript:alert(1)')).toBe(false);
    expect(isWikipediaUrl(null)).toBe(false);
    expect(isCcBySa40LicenseUrl('https://creativecommons.org/licenses/by-sa/4.0/deed.ko')).toBe(
      true,
    );
    expect(isCcBySa40LicenseUrl('https://creativecommons.org/licenses/by/4.0/')).toBe(false);
    expect(isCcBySa40LicenseUrl('https://www.kogl.or.kr/info/licenseType1.do')).toBe(false);
  });

  it('출처 링크(판)는 oldid 하나를 가진 영구 링크만 받는다', () => {
    expect(isWikipediaRevisionUrl('https://ko.wikipedia.org/w/index.php?oldid=38000000')).toBe(
      true,
    );
    expect(
      isWikipediaRevisionUrl('https://ko.wikipedia.org/w/index.php?title=%EC%88%AD&oldid=5'),
    ).toBe(true);
    for (const bad of [
      WIKI_ARTICLE, // 최신판 문서 링크 — 지금 보이는 글과 다를 수 있다
      'https://ko.wikipedia.org/w/index.php?oldid=0',
      'https://ko.wikipedia.org/w/index.php?oldid=12a',
      'https://ko.wikipedia.org/w/index.php?oldid=1&oldid=2',
      'https://en.wikipedia.org/w/index.php?oldid=1',
      'http://ko.wikipedia.org/w/index.php?oldid=1',
      null,
    ]) {
      expect(isWikipediaRevisionUrl(bad)).toBe(false);
    }
  });

  it('위키백과 칸 제목은 발췌임을 드러낸다(웹·모바일 공용)', () => {
    expect(WIKIPEDIA_EXCERPT_LABEL).toBe('위키백과 · 도입부 발췌');
  });

  it('모르는 원천·라이선스 종류나 비거나 틀린 표시 값이면 보이지 않는다(fail-closed)', () => {
    expect(isShowableWikipedia(wiki())).toBe(true);
    for (const bad of [
      wiki({ source: 'namuwiki' }),
      wiki({ license_kind: 'cc_by_4_0' }),
      wiki({ description: '  ' }),
      wiki({ attribution: '' }),
      wiki({ source_url: 'https://evil.example/wiki/a' }),
      wiki({ revision_url: 'http://ko.wikipedia.org/w/index.php?oldid=1' }),
      wiki({ revision_url: WIKI_ARTICLE }), // 판 영구 링크가 아니다
      wiki({ license_url: 'https://evil.example/' }),
    ]) {
      expect(isShowableWikipedia(bad)).toBe(false);
    }
  });

  it('place 카드의 첫 표시 가능 위키백과만 고르고, 필드가 없는 카드도 견딘다', () => {
    expect(cardWikipedia(place([wiki({ source: 'x' }), wiki({ title: '남대문' })]))?.title).toBe(
      '남대문',
    );
    expect(cardWikipedia(place([]))).toBeNull();
    expect(cardWikipedia(null)).toBeNull();
    const { introduction_supplements: _omit, ...legacy } = place([wiki()]);
    expect(cardWikipedia(legacy as unknown as FeatureDetailCard)).toBeNull();
  });

  it('원천 소개문이 있으면 별도 칸, 없으면 소개 자리(이미지만 있어도 소개 자리)', () => {
    expect(wikipediaPlacement(intro({ overview: '원천 소개' }), wiki())).toBe('separate');
    expect(wikipediaPlacement(intro({ overview: null }), wiki())).toBe('intro');
    expect(wikipediaPlacement(null, wiki())).toBe('intro');
    expect(wikipediaPlacement(intro({ overview: '원천 소개' }), null)).toBeNull();
  });

  it('소개 항목 구성 — 소개 안 / 별도 항목 / 이미지가 깨진 원천만이면 항목 없음', () => {
    const none: ReadonlySet<string> = new Set();
    expect(introductionLayout(intro({ overview: '원천' }), wiki(), none)).toMatchObject({
      about: true,
      sourceInAbout: true,
      wikipediaInAbout: null,
      wikipediaSeparate: { title: '숭례문' },
    });
    expect(introductionLayout(intro(), wiki(), none)).toMatchObject({
      about: true,
      sourceInAbout: true,
      wikipediaInAbout: { title: '숭례문' },
      wikipediaSeparate: null,
    });
    expect(introductionLayout(null, wiki(), none)).toMatchObject({
      about: true,
      sourceInAbout: false,
    });
    expect(introductionLayout(intro(), null, new Set([IMAGE]))).toEqual({
      about: false,
      sourceInAbout: false,
      wikipediaInAbout: null,
      wikipediaSeparate: null,
    });
  });
});
