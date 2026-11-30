import { fireEvent, render, screen } from '@testing-library/react';
import type { IntroductionSupplement } from '@pinvi/schemas';
import { Linking } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WikipediaIntroduction } from '../components/WikipediaIntroduction';

const ARTICLE = 'https://ko.wikipedia.org/wiki/%EC%88%AD%EB%A1%80%EB%AC%B8';
const REVISION = 'https://ko.wikipedia.org/w/index.php?oldid=38000000';
const LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko';
const ATTRIBUTION = "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0";

function wiki(over: Partial<IntroductionSupplement> = {}): IntroductionSupplement {
  return {
    source: 'wikipedia',
    title: '숭례문',
    description: '숭례문은 서울의 성곽 남쪽 정문이다.',
    truncated: false,
    attribution: ATTRIBUTION,
    source_url: ARTICLE,
    revision_url: REVISION,
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: LICENSE,
    ...over,
  };
}

const openURL = vi.spyOn(Linking, 'openURL');

beforeEach(() => {
  openURL.mockReset();
  openURL.mockResolvedValue(undefined);
});

describe('WikipediaIntroduction(모바일) — ADR-082', () => {
  it('제목은 화면 낭독기 제목(header)이고 웹과 같은 발췌 표시다', () => {
    render(<WikipediaIntroduction wikipedia={wiki()} />);
    const heading = screen.getByRole('heading', { name: '위키백과 · 도입부 발췌' });
    expect(heading.getAttribute('data-testid')).toBe('place-sheet-wikipedia-label');
    expect(screen.getByTestId('place-sheet-wikipedia-text').textContent).toBe(
      '숭례문은 서울의 성곽 남쪽 정문이다.',
    );
  });

  it('출처 문구(Map 값 그대로)는 보여 준 판(`?oldid=`)을 열고, 라이선스 링크도 함께 있다', () => {
    render(<WikipediaIntroduction wikipedia={wiki()} />);
    const source = screen.getByTestId('place-sheet-wikipedia-source');
    expect(source.textContent).toBe(ATTRIBUTION);
    fireEvent.click(source);
    expect(openURL).toHaveBeenLastCalledWith(REVISION);
    fireEvent.click(screen.getByTestId('place-sheet-wikipedia-license'));
    expect(openURL).toHaveBeenLastCalledWith(LICENSE);
    expect(screen.queryByTestId('place-sheet-wikipedia-read-more')).toBeNull();
  });

  it('잘린 본문의 "전체 읽기"만 문서 최신판으로 보낸다', () => {
    render(<WikipediaIntroduction wikipedia={wiki({ truncated: true })} />);
    fireEvent.click(screen.getByTestId('place-sheet-wikipedia-read-more'));
    expect(openURL).toHaveBeenLastCalledWith(ARTICLE);
  });

  it('판 영구 링크가 아니면 출처 링크를 열지 않는다(화면 이중 확인)', () => {
    render(<WikipediaIntroduction wikipedia={wiki({ revision_url: ARTICLE })} />);
    fireEvent.click(screen.getByTestId('place-sheet-wikipedia-source'));
    expect(openURL).not.toHaveBeenCalled();
  });
});
