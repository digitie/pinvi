import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Alert } from '../lib/alert';
import { usePalette } from '../lib/theme';
import { useState, type ComponentProps } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import {
  BEACH_GUIDE_TITLE,
  beachGuideView,
  contactSegments,
  groupAccessibility,
  hasAccessibilityBadge,
  safeExternalUrl,
  sourceAttributionLine,
  visitGuideHasContent,
  visitGuideRows,
  withDisplayKeys,
  type BeachGuideRow,
  type BeachGuideView,
  type VisitGuideOmittable,
  type VisitGuideRow,
} from '@pinvi/domain';
import type { VisitGuide as VisitGuideData } from '@pinvi/schemas';

/** 연락처 원문은 그대로 두고 그 안의 전화번호만 누르면 전화 앱이 열린다. 원문의 줄마다 줄을 나눈다. */
function ContactText({ text, testID }: { text: string; testID: string }) {
  return (
    <View>
      {withDisplayKeys(text.trim().split(/\r?\n/), (line) => line).map(({ item: line, key }) => (
        <ContactLine key={key} text={line} testID={testID} />
      ))}
    </View>
  );
}

function ContactLine({ text, testID }: { text: string; testID: string }) {
  return (
    <View className="flex-row flex-wrap items-center">
      {withDisplayKeys(contactSegments(text), (segment) => `${segment.kind}|${segment.text}`).map(
        ({ item: segment, key }) =>
          segment.kind === 'tel' ? (
            <Pressable
              key={key}
              accessibilityRole="link"
              accessibilityLabel={`${segment.text} 전화 걸기`}
              onPress={() =>
                void Linking.openURL(segment.href).catch(() =>
                  Alert.alert('전화 앱을 열 수 없습니다.'),
                )
              }
              className="min-h-[48px] justify-center"
              testID={testID}
            >
              <Text className="text-sm text-ink underline">{segment.text}</Text>
            </Pressable>
          ) : (
            <Text key={key} className="text-sm text-body">
              {segment.text}
            </Text>
          ),
      )}
    </View>
  );
}

/** 해수욕장 안내 한 줄의 값 — 관련 사이트는 브라우저로 여는 링크, 비상연락처는 원문 그대로 두고 전화번호만 전화 링크. */
function BeachValue({ row }: { row: BeachGuideRow }) {
  if (row.key === 'related_site') {
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityHint="브라우저에서 열립니다"
        onPress={() => {
          // 화면도 한 번 더 거른다(서버 검증과 이중) — http(s)가 아니면 열지 않는다.
          const href = safeExternalUrl(row.href);
          if (href) void Linking.openURL(href);
        }}
        className="min-h-[48px] justify-center"
        testID="place-sheet-visit-guide-beach-related-site-link"
      >
        <Text className="text-sm text-ink underline">{row.text}</Text>
        {/* 원천이 단 이름과 목적지가 다를 수 있어 목적지 호스트를 함께 보인다(이름이 곧 호스트면 생략). */}
        {row.text !== row.host ? (
          <Text
            className="text-xs text-muted"
            testID="place-sheet-visit-guide-beach-related-site-host"
          >
            {`(${row.host})`}
          </Text>
        ) : null}
      </Pressable>
    );
  }
  if (row.key === 'emergency_contact')
    return <ContactText text={row.text} testID="place-sheet-visit-guide-beach-tel" />;
  return <Text className="text-sm text-body">{row.text}</Text>;
}

/** 해수욕장 안내(해양수산부 해수욕장정보) — 이용 안내 줄과 같은 모양의 별도 칸(ADR-085). */
function BeachSection({ view }: { view: BeachGuideView }) {
  return (
    <View className="gap-1.5" testID="place-sheet-visit-guide-beach">
      <Text accessibilityRole="header" className="text-sm font-semibold text-ink">
        {BEACH_GUIDE_TITLE}
      </Text>
      {view.rows.map((row) => (
        <View key={row.key} className="gap-0.5" testID={`place-sheet-visit-guide-beach-${row.key}`}>
          <Text className="text-sm font-semibold text-muted">{row.label}</Text>
          <BeachValue row={row} />
        </View>
      ))}
    </View>
  );
}

/** 배지 겸 펼침 버튼 — 색만으로 뜻을 전하지 않도록 글자와 펼침 표시(화살표)를 함께 둔다. */
function BadgeToggle({
  label,
  expanded,
  onToggle,
  testID,
}: {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  testID: string;
}) {
  const { ink, onSelected } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onToggle}
      android_ripple={{ foreground: true }}
      className={`min-h-12 flex-row items-center gap-2 self-start overflow-hidden px-4 active:opacity-75 ${expanded ? 'rounded-pv-option bg-pv-selected' : 'rounded-full bg-surface-strong'}`}
      testID={testID}
    >
      <Text className={`text-sm font-semibold ${expanded ? 'text-pv-on-selected' : 'text-ink'}`}>
        {label}
      </Text>
      {expanded ? (
        <ChevronUp size={18} color={onSelected} />
      ) : (
        <ChevronDown size={18} color={ink} />
      )}
    </Pressable>
  );
}

export function GuideRows({ rows }: { rows: VisitGuideRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <View key={row.key} className="gap-0.5" testID={`place-sheet-visit-guide-${row.key}`}>
          <Text className="text-sm font-semibold text-muted">{row.label}</Text>
          {withDisplayKeys(row.lines, (line) => line).map(({ item: line, key }) =>
            row.key === 'inquiry' ? (
              <ContactText key={key} text={line} testID="place-sheet-visit-guide-inquiry-tel" />
            ) : (
              <Text key={key} className="text-sm text-body">
                {line}
              </Text>
            ),
          )}
        </View>
      ))}
    </>
  );
}

/**
 * 이용 안내(Map visitor_info): 원천 문장 그대로의 이용시간·휴무·요금·주차 등 + 무장애 배지(눌러 펼침) +
 * 출처(+ 기준일). 문장은 텍스트로만 그린다(RN Text는 줄바꿈을 그대로 보인다). 반려동물 동반 여부는 `pet_note`
 * 줄 하나다(배지 없음 — Map ADR-126 개정 2026-11-30).
 */
export function VisitGuide({
  guide,
  omit,
}: {
  guide: VisitGuideData;
  /** 같은 시트의 영업 정보 항목이 이미 보이는 줄(이용시간·휴무) — 겹치지 않게 뺀다. */
  omit?: readonly VisitGuideOmittable[];
}) {
  const [open, setOpen] = useState(false);
  const rows = visitGuideRows(guide, { omit });
  const accessibility = hasAccessibilityBadge(guide) ? groupAccessibility(guide.accessibility) : [];
  const beach = beachGuideView(guide);
  if (rows.length === 0 && accessibility.length === 0 && !beach) return null;
  return (
    <View className="gap-2" testID="place-sheet-visit-guide">
      {beach ? <BeachSection view={beach} /> : null}
      <GuideRows rows={rows} />
      {accessibility.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          <BadgeToggle
            label="무장애 안내"
            expanded={open}
            onToggle={() => setOpen((current) => !current)}
            testID="place-sheet-visit-guide-accessibility-toggle"
          />
        </View>
      ) : null}
      {open && accessibility.length > 0 ? (
        <View className="gap-2" testID="place-sheet-visit-guide-accessibility">
          {accessibility.map((view) => (
            <View key={view.group} className="gap-0.5">
              <Text accessibilityRole="header" className="text-xs font-semibold text-muted">
                {view.label}
              </Text>
              {withDisplayKeys(view.items, (note) => `${note.facility}|${note.text}`).map(
                ({ item, key }) => (
                  <Text key={key} className="text-sm text-body">
                    {item.label}: {item.text}
                  </Text>
                ),
              )}
            </View>
          ))}
        </View>
      ) : null}
      <Text className="text-xs text-muted" testID="place-sheet-visit-guide-attribution">
        {sourceAttributionLine(guide)}
      </Text>
    </View>
  );
}

/** 원천마다 하나씩 이어 보이는 이용 안내. 보일 것이 없으면 자리도 차지하지 않는다. */
export function VisitGuides({ guides }: { guides: readonly ComponentProps<typeof VisitGuide>[] }) {
  const shown = guides.filter(({ guide, omit }) => visitGuideHasContent(guide, { omit }));
  if (shown.length === 0) return null;
  return (
    <View className="gap-3">
      {shown.map((props) => (
        <VisitGuide key={props.guide.provider} {...props} />
      ))}
    </View>
  );
}
