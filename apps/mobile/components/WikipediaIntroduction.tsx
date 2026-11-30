import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import {
  WIKIPEDIA_EXCERPT_LABEL,
  introductionNeedsCollapse,
  isCcBySa40LicenseUrl,
  isWikipediaRevisionUrl,
  isWikipediaUrl,
} from '@pinvi/domain';
import type { IntroductionSupplement } from '@pinvi/schemas';

function ExternalLinkText({
  url,
  allowed,
  label,
  testID,
}: {
  url: string;
  allowed: boolean;
  label: string;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="브라우저에서 열립니다"
      onPress={() => {
        if (allowed) void Linking.openURL(url);
      }}
      className="min-h-11 justify-center"
      testID={testID}
    >
      <Text className="text-xs text-ink underline">{label}</Text>
    </Pressable>
  );
}

/**
 * 위키백과 소개(ADR-082 · Map ADR-131) — 웹 `WikipediaIntroduction` 모바일 대응. 호출부는 `cardWikipedia()`가
 * 고른 값만 넘긴다. 제목 `위키백과 · 도입부 발췌`(웹과 같은 `WIKIPEDIA_EXCERPT_LABEL`)는 화면 낭독기 제목
 * (`accessibilityRole="header"`)이다. 본문은 원문 그대로 텍스트로만 그리고 다른 글과 합치지 않는다. CC BY-SA 4.0
 * 의무로 출처 문구(Map `attribution` 그대로 — 변경 표시 포함)를 **보여 준 판**(`revision_url`, `?oldid=`) 링크로,
 * 라이선스 링크를 늘 함께 보인다. 잘린 본문의 "전체 읽기"만 문서 최신판(`source_url`)으로 보낸다. 공공누리 표시는
 * 붙이지 않는다.
 */
export function WikipediaIntroduction({ wikipedia }: { wikipedia: IntroductionSupplement }) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = introductionNeedsCollapse(wikipedia.description);
  return (
    <View className="gap-1" testID="place-sheet-wikipedia">
      <Text
        accessibilityRole="header"
        className="text-xs font-semibold text-muted"
        testID="place-sheet-wikipedia-label"
      >
        {WIKIPEDIA_EXCERPT_LABEL}
      </Text>
      <Text
        className="text-sm text-body"
        numberOfLines={collapsible && !expanded ? 4 : undefined}
        testID="place-sheet-wikipedia-text"
      >
        {wikipedia.description}
      </Text>
      {collapsible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((value) => !value)}
          className="min-h-11 justify-center"
          testID="place-sheet-wikipedia-toggle"
        >
          <Text className="text-xs font-semibold text-ink underline">
            {expanded ? '소개 접기' : '소개 더 보기'}
          </Text>
        </Pressable>
      ) : null}
      {wikipedia.truncated ? (
        <ExternalLinkText
          url={wikipedia.source_url}
          allowed={isWikipediaUrl(wikipedia.source_url)}
          label="위키백과에서 전체 읽기"
          testID="place-sheet-wikipedia-read-more"
        />
      ) : null}
      <Text className="text-xs text-muted">출처</Text>
      <ExternalLinkText
        url={wikipedia.revision_url}
        allowed={isWikipediaRevisionUrl(wikipedia.revision_url)}
        label={wikipedia.attribution}
        testID="place-sheet-wikipedia-source"
      />
      <ExternalLinkText
        url={wikipedia.license_url}
        allowed={isCcBySa40LicenseUrl(wikipedia.license_url)}
        label={`${wikipedia.license_label} 라이선스`}
        testID="place-sheet-wikipedia-license"
      />
    </View>
  );
}
