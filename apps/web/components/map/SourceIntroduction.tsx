'use client';

import { ImageCredit } from '@/components/map/ImageCredit';
import {
  SOURCE_IMAGE_FIT,
  imageCredit,
  introductionNeedsCollapse,
  introductionOverviewAttribution,
  moreImagesLabel,
  unverifiedImageCaption,
  visibleIntroductionImages,
  visibleUnverifiedImages,
} from '@pinvi/domain';
import type {
  SourceImage,
  SourceIntroduction as SourceIntroductionData,
  UnverifiedSourceImage,
} from '@pinvi/schemas';
import { useId, useState } from 'react';

const NO_FAILED: ReadonlySet<string> = new Set();
const LINK_CLASS = 'text-ink underline underline-offset-2 hover:text-body';

/**
 * 원본 이미지 1장 + 그 이미지의 출처·공공누리 표시. 원본 URL을 그대로 보이고 원본으로 연결한다. 변경금지
 * (제3·4유형)를 지키려고 유형과 상관없이 모든 이미지를 크롭·필터·오버레이·모서리 깎기 없이 원본 비율
 * (`SOURCE_IMAGE_FIT` = `object-contain`, `@pinvi/domain` 공용 규칙 — ADR-080)로만 그린다.
 * 너비를 채워 표시하고 세로 사진만 화면 높이에 맞춰 제한한다. 불러오지 못하면 부모가
 * 틀과 표시를 함께 뺀다. 출처(관광사진은 촬영자까지 — ADR-085)와 공공누리 유형은 이미지마다 다를 수 있어
 * 이미지마다 붙인다.
 */
function OriginalImage({
  image,
  introduction,
  testId,
  onError,
}: {
  image: SourceImage;
  introduction: SourceIntroductionData;
  testId: string;
  onError: () => void;
}) {
  // 보이는 이미지(`visibleIntroductionImages`)만 온다 — 출처표시를 붙일 수 있는 이미지다.
  const credit = imageCredit(image, introduction);
  return (
    <figure className="space-y-1" data-testid={`${testId}-figure`}>
      <a
        href={image.url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="flex min-h-28 items-center justify-center border border-hairline bg-surface-soft p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        aria-label={`${image.alt} — 원본 이미지 새 창으로 보기`}
        data-testid={`${testId}-image-link`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 원본 그대로 표시(next/image 최적화 = 변형 금지) */}
        <img
          src={image.url}
          alt={image.alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={onError}
          className="block h-auto max-h-[clamp(14rem,42svh,28rem)] w-full object-contain"
          style={{ objectFit: SOURCE_IMAGE_FIT }}
          data-testid={`${testId}-image`}
          data-no-derivatives={image.no_derivatives ? 'true' : 'false'}
        />
      </a>
      {credit && (
        <figcaption className="text-xs text-muted" data-testid={`${testId}-image-credit`}>
          <ImageCredit
            credit={credit}
            licenseLabel={image.license_label}
            licenseUrl={image.license_url}
            koglType={image.kogl_type}
            testId={testId}
          />
        </figcaption>
      )}
    </figure>
  );
}

/**
 * 공공누리 유형 미확인 원본 이미지 1장(국가유산, 내부 테스트 단계) + 그 이미지의 출처·"유형 확인 중" 안내.
 * 조건을 모르므로 가장 엄격하게 — 크롭·필터·오버레이·모서리 깎기 없이 원본 비율(`SOURCE_IMAGE_FIT`, ADR-080 "모든 표시 지점" 규칙)로만 그리고,
 * 캡션은 이미지 밖에 둔다. 공공누리 링크는 없다(유형을 모른다).
 */
function UnverifiedImage({
  image,
  testId,
  onError,
}: {
  image: UnverifiedSourceImage;
  testId: string;
  onError: () => void;
}) {
  return (
    <figure className="space-y-1" data-testid={`${testId}-unverified-figure`}>
      <a
        href={image.url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="flex min-h-28 items-center justify-center border border-hairline bg-surface-soft p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        aria-label={`${image.alt} — 원본 이미지 새 창으로 보기`}
        data-testid={`${testId}-unverified-image-link`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 원본 그대로 표시(next/image 최적화 = 변형 금지) */}
        <img
          src={image.url}
          alt={image.alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={onError}
          className="block h-auto max-h-[clamp(14rem,42svh,28rem)] w-full object-contain"
          style={{ objectFit: SOURCE_IMAGE_FIT }}
          data-testid={`${testId}-unverified-image`}
          data-no-derivatives="true"
        />
      </a>
      <figcaption className="text-xs text-muted" data-testid={`${testId}-unverified-caption`}>
        {unverifiedImageCaption(image)}
      </figcaption>
    </figure>
  );
}

export interface SourceIntroductionProps {
  introduction: SourceIntroductionData;
  testId: string;
  /**
   * 불러오지 못한 이미지 URL. 부모(장소 정보 패널)가 넘기면 부모가 "보여 줄 것이 있는지"를 같은 기준으로
   * 판정해 빈 항목을 만들지 않는다. 넘기지 않으면 이 컴포넌트가 스스로 기억한다.
   */
  failedImageUrls?: ReadonlySet<string>;
  onImageError?: (url: string) => void;
}

/**
 * 이미지 영역 — 한 장이면 그 한 장, 여러 장이면 가로 갤러리. 공공누리 유형 확인 이미지 뒤에 유형 미확인
 * 이미지(국가유산, 내부 테스트 단계)를 이어 그린다. 레이아웃(한 장/갤러리)은 처음 받은(허용된) 장수로 정한다 —
 * 갤러리에서 한 장이 깨져 1장이 남아도 틀이 바뀌지 않게.
 */
function IntroductionImages({
  introduction,
  failed,
  testId,
  onError,
}: {
  introduction: SourceIntroductionData;
  failed: ReadonlySet<string>;
  testId: string;
  onError: (url: string) => void;
}) {
  const images = visibleIntroductionImages(introduction, failed);
  const unverified = visibleUnverifiedImages(introduction, failed);
  const total = images.length + unverified.length;
  if (total === 0) return null;
  const gallery =
    visibleIntroductionImages(introduction, NO_FAILED).length +
      visibleUnverifiedImages(introduction, NO_FAILED).length >
    1;
  if (!gallery) {
    const image = images[0];
    if (image) {
      return (
        <OriginalImage
          image={image}
          introduction={introduction}
          testId={testId}
          onError={() => onError(image.url)}
        />
      );
    }
    const single = unverified[0]!;
    return <UnverifiedImage image={single} testId={testId} onError={() => onError(single.url)} />;
  }
  return (
    <ul
      className="flex w-full min-w-0 snap-x gap-2 overflow-x-auto overscroll-x-contain pb-1 [contain:inline-size]"
      aria-label={`사진 ${total}장`}
      data-testid={`${testId}-gallery`}
    >
      {images.map((image) => (
        <li key={image.url} className="w-[94%] shrink-0 snap-start">
          <OriginalImage
            image={image}
            introduction={introduction}
            testId={testId}
            onError={() => onError(image.url)}
          />
        </li>
      ))}
      {unverified.map((image) => (
        <li key={image.url} className="w-[94%] shrink-0 snap-start">
          <UnverifiedImage image={image} testId={testId} onError={() => onError(image.url)} />
        </li>
      ))}
    </ul>
  );
}

/** 소개문 — 텍스트로만 그리고, 길면 접어 두고 "더 보기"로 펼친다. */
function IntroductionOverview({ text, testId }: { text: string; testId: string }) {
  const overviewId = useId();
  const [expanded, setExpanded] = useState(false);
  const collapsible = introductionNeedsCollapse(text);
  return (
    <div>
      <p
        id={overviewId}
        className={`whitespace-pre-line break-words text-sm text-body ${
          collapsible && !expanded ? 'line-clamp-4' : ''
        }`}
        data-testid={`${testId}-overview`}
      >
        {text}
      </p>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls={overviewId}
          className={`mt-1 inline-flex min-h-12 items-center text-xs font-semibold ${LINK_CLASS}`}
          data-testid={`${testId}-overview-toggle`}
        >
          {expanded ? '소개 접기' : '소개 더 보기'}
        </button>
      )}
    </div>
  );
}

/**
 * 출처 장소 소개: 원본 이미지(여러 장이면 가로 갤러리) · 소개문(길면 접기) · 소개문 출처(+ 기준일).
 *
 * 소개문은 서버가 HTML을 걷어 낸 평문이고 여기서도 텍스트로만 그린다(`dangerouslySetInnerHTML` 금지).
 * 출처 표시: 이미지는 이미지마다 그 이미지의 출처·공공누리 표시를, 소개문은 블록 아래 소개 출처를 붙인다 — 국가유산
 * 소개문 + 관광사진처럼 둘이 다를 수 있다(ADR-085). 소개문이 없으면 블록 아래 줄은 없다(보이는 것과 어긋나지 않게).
 */
export function SourceIntroduction({
  introduction,
  testId,
  failedImageUrls,
  onImageError,
}: SourceIntroductionProps) {
  const [ownFailed, setOwnFailed] = useState<ReadonlySet<string>>(() => new Set());
  const failed = failedImageUrls ?? ownFailed;
  const markFailed = (url: string) => {
    if (onImageError) onImageError(url);
    else setOwnFailed((prev) => new Set(prev).add(url));
  };
  const { overview } = introduction;
  // 깨진 이미지·허용 밖 이미지는 빈 틀을 남기지 않고 뺀다 — 다 빠지고 소개문도 없으면 블록째 숨긴다.
  const hasImages =
    visibleIntroductionImages(introduction, failed).length +
      visibleUnverifiedImages(introduction, failed).length >
    0;
  if (!overview && !hasImages) return null;
  const overviewAttribution = introductionOverviewAttribution(introduction);
  // 10장 상한으로 싣지 못한 사진(ADR-085) — 잘린 줄 모르지 않게 갤러리 아래에 알린다.
  const more = hasImages ? moreImagesLabel(introduction) : null;
  return (
    <div className="space-y-2" data-testid={testId} data-provider={introduction.provider}>
      <IntroductionImages
        introduction={introduction}
        failed={failed}
        testId={testId}
        onError={markFailed}
      />
      {more && (
        <p className="text-xs text-muted" data-testid={`${testId}-more-images`}>
          {more}
        </p>
      )}
      {overview && <IntroductionOverview text={overview} testId={testId} />}
      {overviewAttribution && (
        <p className="text-xs text-muted" data-testid={`${testId}-attribution`}>
          {overviewAttribution}
        </p>
      )}
    </div>
  );
}
