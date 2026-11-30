import type { ImageCredit as ImageCreditData } from '@pinvi/domain';
import { ExternalLink } from 'lucide-react';

const LINK_CLASS = 'text-ink underline underline-offset-2 hover:text-body';

/**
 * 공공누리 출처표시(ADR-085) — 약관 예시 `'저작물명(작성자:OOO)'` + 문체부 안내 "공공기관명과 누리집 URL" + 공공누리
 * 유형 링크. `'근정전'(작성자: 김지호) · 출처: 한국관광공사, 포토코리아↗ · 공공누리 제1유형: 출처표시↗`. 누리집 링크는
 * 원 출처 페이지(원본 파일이 아니다)이고 새 창이다. 이미지 밖에 붙인다(오버레이 금지 — ADR-080). 말줄임하지 않는다.
 */
export function ImageCredit({
  credit,
  licenseLabel,
  licenseUrl,
  koglType,
  testId,
  compact = false,
}: {
  credit: ImageCreditData;
  licenseLabel: string;
  licenseUrl: string;
  koglType: number;
  testId: string;
  /**
   * 좁은 표시 지점(마커 팝업) — 기관명 자체를 출처 누리집 링크로 건다(누리집 이름은 링크의 낭독 이름·툴팁으로). 표시는
   * 짧아도 기관명·누리집 링크·공공누리 유형은 그대로 있다.
   */
  compact?: boolean;
}) {
  const site = (
    <a
      href={credit.site.url}
      target="_blank"
      rel="noopener noreferrer"
      title={compact ? credit.site.name : undefined}
      className={compact ? LINK_CLASS : `inline-flex items-center gap-0.5 ${LINK_CLASS}`}
      data-testid={`${testId}-image-source-site`}
    >
      {compact ? credit.organization : credit.site.name}
      {!compact && <ExternalLink className="h-3 w-3" aria-hidden="true" />}
      <span className="sr-only">{compact ? `(${credit.site.name}, 새 창)` : '(새 창)'}</span>
    </a>
  );
  return (
    <>
      {credit.work && (
        <>
          <span className="break-words" data-testid={`${testId}-image-work`}>
            {credit.work}
          </span>
          {' · '}
        </>
      )}
      <span className="break-words" data-testid={`${testId}-image-attribution`}>
        {compact ? (
          <>출처: {site}</>
        ) : (
          <>
            출처: {credit.organization}, {site}
          </>
        )}
      </span>
      {' · '}
      <a
        href={licenseUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-0.5 ${LINK_CLASS}`}
        data-testid={`${testId}-license`}
        data-kogl-type={koglType}
      >
        {licenseLabel}
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
        <span className="sr-only">(새 창)</span>
      </a>
    </>
  );
}
