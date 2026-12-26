import { fireEvent, render, screen, within } from '@testing-library/react';
import type { SourceImage, SourceIntroduction as Intro, VisitGuide as Guide } from '@pinvi/schemas';
import { Linking } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlacePhotoPreview, SourceIntroduction } from '../components/SourceIntroduction';
import { VisitGuide } from '../components/VisitGuide';

/*
 * Map 2차 원천의 장소 안내(ADR-085) — 모바일 장소 시트의 소개·이용 안내 칸.
 * 관광사진(사진마다 촬영자 출처), 해양수산부 해수욕장 안내(폭·길이·특징·관련 사이트·비상연락처 전화).
 */

const GALLERY = 'https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg';
const NONE: ReadonlySet<string> = new Set();

function photo(over: Partial<SourceImage> = {}): SourceImage {
  return {
    url: GALLERY,
    alt: '근정전',
    title: '근정전',
    author: '김지호',
    attribution: '한국관광공사',
    kogl_type: 1,
    no_derivatives: false,
    license_label: '공공누리 제1유형: 출처표시',
    license_url: 'https://www.kogl.or.kr/info/licenseType1.do',
    ...over,
  };
}

function intro(over: Partial<Intro> = {}): Intro {
  return {
    provider: 'krheritage',
    attribution: '국가유산청, www.khs.go.kr',
    reference_date: null,
    overview: '조선의 정궁이다.',
    images: [photo()],
    kogl_type: 1,
    license_label: null,
    license_url: null,
    ...over,
  };
}

function guide(over: Partial<Guide> = {}): Guide {
  return {
    provider: 'mof_beach',
    attribution: '해양수산부',
    reference_date: null,
    usage_hours: null,
    rest_days: null,
    parking: null,
    parking_fee: null,
    fees: [],
    fee_text: null,
    discount: null,
    reservation: null,
    inquiry: null,
    transport: null,
    facilities: null,
    capacity: null,
    accommodation_available: null,
    pet_note: null,
    accessibility: [],
    beach: {
      characteristics: '모래',
      width_m: 60,
      length_m: 1800,
      related_site_name: '강릉 관광',
      related_site_url: 'http://www.gn.go.kr/tour',
      emergency_contact: '경포보건지소(033-640-4531)',
    },
    ...over,
  };
}

const openURL = vi.spyOn(Linking, 'openURL');

beforeEach(() => {
  openURL.mockReset();
  openURL.mockResolvedValue(undefined);
});

describe('저장한 여행 장소의 대표 사진', () => {
  it('깨진 사진을 건너뛰고 유형 미확인 사진은 출처 안내와 함께 보여 준다', () => {
    const other = 'https://www.khs.go.kr/images/test.jpg';
    const introduction = intro({
      unverified_images: [
        {
          url: other,
          alt: '경포대',
          attribution: '국가유산청',
          notice: '공공누리 유형 확인 중',
          source_license_code: null,
          no_derivatives: true,
        },
      ],
    });
    const preview = (...failed: string[]) => (
      <PlacePhotoPreview
        introduction={introduction}
        failedImageUrls={new Set(failed)}
        onImageError={vi.fn()}
      />
    );
    const { container, rerender } = render(preview());
    expect(screen.getByTestId('place-sheet-introduction-image')).toBeTruthy();
    expect(screen.queryByTestId('place-sheet-introduction-unverified-image')).toBeNull();
    rerender(preview(GALLERY));
    expect(screen.getByTestId('place-sheet-introduction-unverified-image')).toBeTruthy();
    expect(screen.getByText('출처: 국가유산청 · 공공누리 유형 확인 중')).toBeTruthy();
    expect(screen.queryByTestId('place-sheet-introduction-license')).toBeNull();
    rerender(preview(GALLERY, other));
    expect(container.childElementCount).toBe(0);
  });
});

describe('SourceIntroduction(모바일) — 관광사진 출처(ADR-085)', () => {
  it('국가유산 장소의 관광사진은 사진마다 촬영자 출처를, 소개문 출처는 블록 아래 따로 붙인다', () => {
    render(
      <SourceIntroduction introduction={intro()} failedImageUrls={NONE} onImageError={vi.fn()} />,
    );
    expect(screen.getByTestId('place-sheet-introduction-image')).toBeTruthy();
    fireEvent.click(screen.getByTestId('place-sheet-introduction-image-link'));
    expect(openURL).toHaveBeenLastCalledWith(GALLERY);
    // 공공누리 제1유형 출처표시 — '저작물명'(작성자: …) · 출처: 기관, 누리집(포토코리아) 링크(ADR-085).
    expect(screen.getByTestId('place-sheet-introduction-image-work').textContent).toBe(
      "'근정전'(작성자: 김지호)",
    );
    expect(screen.getByTestId('place-sheet-introduction-image-attribution').textContent).toBe(
      '출처: 한국관광공사, ',
    );
    fireEvent.click(screen.getByTestId('place-sheet-introduction-image-source-site'));
    expect(openURL).toHaveBeenLastCalledWith('https://phoko.visitkorea.or.kr/');
    expect(screen.getByTestId('place-sheet-introduction-attribution').textContent).toBe(
      '출처: 국가유산청, www.khs.go.kr',
    );
  });

  it('관광사진만 있는 장소(소개문 없음)는 블록 아래 출처 줄 없이 사진 출처만', () => {
    render(
      <SourceIntroduction
        introduction={intro({
          provider: 'tourapi_photo_gallery',
          attribution: '한국관광공사 관광사진 갤러리',
          overview: null,
        })}
        failedImageUrls={NONE}
        onImageError={vi.fn()}
      />,
    );
    expect(screen.getByTestId('place-sheet-introduction-image-work').textContent).toBe(
      "'근정전'(작성자: 김지호)",
    );
    expect(screen.queryByTestId('place-sheet-introduction-attribution')).toBeNull();
    expect(screen.queryByTestId('place-sheet-introduction-more-images')).toBeNull();
  });

  it('10장 상한으로 싣지 못한 사진이 있으면 "사진 N장 더 있음"', () => {
    render(
      <SourceIntroduction
        introduction={intro({ images_omitted: 4 })}
        failedImageUrls={NONE}
        onImageError={vi.fn()}
      />,
    );
    expect(screen.getByTestId('place-sheet-introduction-more-images').textContent).toBe(
      '사진 4장 더 있음',
    );
  });

  it('국가유산 장소에서 출처 없는 사진·한국관광공사 서버가 아닌 사진은 그리지 않는다', () => {
    const { container } = render(
      <SourceIntroduction
        introduction={intro({
          images: [
            photo({ attribution: undefined }),
            photo({ url: `${GALLERY}?b`, attribution: '국가유산청' }),
            photo({ url: 'https://www.khs.go.kr/a.jpg' }),
          ],
        })}
        failedImageUrls={NONE}
        onImageError={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('place-sheet-introduction-image')).toBeNull();
    expect(container.textContent).toContain('조선의 정궁이다.');
  });
});

describe('VisitGuide(모바일) — 해수욕장 안내(ADR-085)', () => {
  it('제목(header)과 폭·길이(단위)·특징·관련 사이트·비상연락처를 보이고 출처를 붙인다', () => {
    render(<VisitGuide guide={guide()} />);
    const section = screen.getByTestId('place-sheet-visit-guide-beach');
    expect(within(section).getByRole('heading', { name: '해수욕장 안내' })).toBeTruthy();
    expect(within(section).getByTestId('place-sheet-visit-guide-beach-width').textContent).toBe(
      '해변 폭60m',
    );
    expect(within(section).getByTestId('place-sheet-visit-guide-beach-length').textContent).toBe(
      '해변 길이(총연장)1,800m',
    );
    expect(
      within(section).getByTestId('place-sheet-visit-guide-beach-emergency_contact').textContent,
    ).toBe('비상연락처경포보건지소(033-640-4531)');
    expect(screen.getByTestId('place-sheet-visit-guide-attribution').textContent).toBe(
      '출처: 해양수산부',
    );
  });

  it('관련 사이트는 원천 링크를 열고, 전화번호는 tel로 건다', () => {
    render(<VisitGuide guide={guide()} />);
    fireEvent.click(screen.getByTestId('place-sheet-visit-guide-beach-related-site-link'));
    expect(openURL).toHaveBeenLastCalledWith('http://www.gn.go.kr/tour');
    fireEvent.click(screen.getByTestId('place-sheet-visit-guide-beach-tel'));
    expect(openURL).toHaveBeenLastCalledWith('tel:0336404531');
  });

  it('안전하지 않은 링크·자리표시는 칸에서 빠지고, 해수욕장 원천이 아니면 그리지 않는다', () => {
    const { container, rerender } = render(
      <VisitGuide
        guide={guide({
          beach: {
            characteristics: '없음',
            width_m: 0,
            length_m: 1800,
            related_site_name: '강릉 관광',
            related_site_url: 'javascript:alert(1)',
            emergency_contact: null,
          },
        })}
      />,
    );
    expect(screen.queryByTestId('place-sheet-visit-guide-beach-related-site-link')).toBeNull();
    expect(screen.queryByTestId('place-sheet-visit-guide-beach-characteristics')).toBeNull();
    expect(screen.getByTestId('place-sheet-visit-guide-beach-length')).toBeTruthy();
    expect(openURL).not.toHaveBeenCalled();
    rerender(<VisitGuide guide={{ ...guide(), provider: 'tourapi' }} />);
    expect(container.textContent).toBe('');
  });
});
