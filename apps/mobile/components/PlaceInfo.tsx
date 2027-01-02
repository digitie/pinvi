import { useQuery } from '@tanstack/react-query';
import { featureApi } from '@pinvi/api-client';
import {
  ALERT_CHECK_TITLE,
  alertCheckDay,
  alertCheckLine,
  alertCheckSection,
  infoTextNeedsCollapse,
  kstDate,
  SAFETY_LOADING_TEXT,
  ZONES_FAILED_TEXT,
  zoneLegend,
  LANDSLIDE_NOTES,
  LANDSLIDE_SITE_URL,
  landslideTimeLine,
  landslideUnknownText,
  withOccurrenceKeys,
} from '@pinvi/domain';
import type {
  AlertCheck,
  FeatureDetailCard,
  InfoBlock,
  InfoRow,
  InfoSection,
  PlaceArticle,
  PlacePick,
  SafetySign,
  TripView,
} from '@pinvi/schemas';
import { useMinuteNow } from '@pinvi/hooks';
import {
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleQuestionMark,
  TriangleAlert,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { apiClient } from '../lib/api';
import { useHeritageZones } from '../lib/heritageZones';
import { isOff, useFeatureSafety } from '../lib/useFeatureSafety';
import { useShowHeritageZones } from '../lib/useShowHeritageZones';
import { usePalette } from '../lib/theme';
import { FactLink } from './MapPlaceFacts';
import { infoIcon, PickIcon, signIcon } from './placeInfoIcons';
import { Sentence } from './ui';

/** 서버가 준 자료 칸을 그린다. 순서와 문구는 서버가 정한다(`docs/design/new-source-data.md`). */

/** 넘치면 값이 이름 아래로 내려간다(큰 글자). */
function Rows({ rows }: { rows: InfoRow[] }) {
  return (
    <View className="gap-2">
      {withOccurrenceKeys(rows, (row) => `${row.title}|${row.line ?? ''}`).map(
        ({ item: row, key }) => (
          <View key={key}>
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
              <Sentence className="shrink font-pinvi-semibold text-ink">{row.title}</Sentence>
              {row.aside ? <Text className="text-sm text-ink">{row.aside}</Text> : null}
            </View>
            {row.line ? <Sentence>{row.line}</Sentence> : null}
            {row.tag ? (
              <View className="mt-1 self-start rounded-sm bg-surface-strong px-2 py-0.5">
                <Text className="text-xs font-pinvi-semibold text-ink">{row.tag}</Text>
              </View>
            ) : null}
          </View>
        ),
      )}
    </View>
  );
}

/** 지난 이력처럼 처음에 접어 두는 줄. */
function FoldedRows({ fold }: { fold: NonNullable<InfoBlock['fold']> }) {
  const { ink } = usePalette();
  const [open, setOpen] = useState(false);
  const Arrow = open ? ChevronUp : ChevronDown;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="-my-1 min-h-12 flex-row items-center gap-2"
      >
        <Text className="flex-1 text-sm font-pinvi-semibold text-ink">{fold.title}</Text>
        <Arrow size={20} color={ink} />
      </Pressable>
      {open ? <Rows rows={fold.rows} /> : null}
    </View>
  );
}

function LongText({ children }: { children: string }) {
  const [all, setAll] = useState(false);
  const long = infoTextNeedsCollapse(children);
  return (
    <View>
      <Sentence numberOfLines={long && !all ? 4 : undefined}>{children}</Sentence>
      {long ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: all }}
          onPress={() => setAll(!all)}
          className="min-h-12 justify-center"
        >
          <Text className="text-sm font-pinvi-semibold text-ink underline">
            {all ? '접기' : '더 보기'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Block({ block }: { block: InfoBlock }) {
  return (
    <View className="gap-2">
      {block.head ? (
        <Text className="text-xs font-pinvi-semibold text-muted">{block.head}</Text>
      ) : null}
      {block.facts.length ? (
        <View className="gap-1.5">
          {block.facts.map(({ label, value }) => (
            <View key={label} className="flex-row flex-wrap items-start gap-x-3">
              <Text className="min-w-20 text-sm text-muted">{label}</Text>
              <Sentence className="min-w-32 flex-1 text-ink">{value}</Sentence>
            </View>
          ))}
        </View>
      ) : null}
      {block.text ? <LongText>{block.text}</LongText> : null}
      {block.rows.length ? <Rows rows={block.rows} /> : null}
      {block.fold ? <FoldedRows fold={block.fold} /> : null}
      {block.days.length ? (
        <View className="gap-1">
          {block.days.map((day) => (
            <View
              key={day.label}
              accessible
              className="flex-row flex-wrap items-center justify-between gap-x-3"
            >
              <Text className="text-sm text-body">{day.label}</Text>
              <Text className={`text-sm text-ink ${day.strong ? 'font-pinvi-semibold' : ''}`}>
                {day.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {block.bars.length ? <Bars bars={block.bars} /> : null}
      {block.note ? <Sentence className="text-xs text-muted">{block.note}</Sentence> : null}
      {block.link ? <FactLink {...block.link} /> : null}
      {block.source ? <Sentence className="text-xs text-muted">{block.source}</Sentence> : null}
    </View>
  );
}

function Bars({ bars }: { bars: InfoBlock['bars'] }) {
  return (
    <View className="gap-1.5">
      {bars.map((bar) => (
        <View key={bar.label} accessible className="flex-row flex-wrap items-center gap-x-2">
          <Text className="min-w-[72px] text-sm text-body">{bar.label}</Text>
          <View className="h-2.5 min-w-24 flex-1 overflow-hidden rounded-full bg-surface-strong">
            <View
              className={`h-full rounded-full ${bar.strong ? 'bg-ink' : 'bg-border-strong'}`}
              style={{ width: `${bar.value}%` }}
            />
          </View>
          <Text className="min-w-16 text-right text-xs font-pinvi-semibold text-ink">
            {bar.mark ?? ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** 접는 줄 하나. 아이콘은 `id`로 정한다. */
export function InfoDisclosure({
  section,
  first = true,
  last = true,
}: {
  section: InfoSection;
  first?: boolean;
  last?: boolean;
}) {
  const { ink, muted, warning } = usePalette();
  const [open, setOpen] = useState(false);
  const Icon = infoIcon(section.id);
  const Arrow = open ? ChevronUp : ChevronDown;
  return (
    <View
      testID={`info-section-${section.id}`}
      className={`overflow-hidden bg-surface-soft ${first ? 'rounded-t-pv-option' : 'rounded-t-md'} ${last ? 'rounded-b-pv-option' : 'rounded-b-md'}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[section.title, section.summary].filter(Boolean).join(', ')}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-[56px] flex-row items-center gap-3 px-4 py-2 active:bg-surface-strong"
      >
        <Icon size={20} color={section.tone === 'warn' ? warning : muted} />
        <View className="flex-1">
          <Sentence className="font-pinvi-semibold text-ink">{section.title}</Sentence>
          {section.summary ? (
            <Sentence className="text-xs text-muted">{section.summary}</Sentence>
          ) : null}
        </View>
        <Arrow size={20} color={ink} />
      </Pressable>
      {open ? (
        <View className="gap-3 px-4 pb-4">
          {section.id === 'heritage-zones' ? <ZoneNote /> : null}
          {withOccurrenceKeys(section.blocks, (block) => JSON.stringify(block)).map(
            ({ item, key }) => (
              <Block key={key} block={item} />
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

function Disclosures({ sections }: { sections: InfoSection[] }) {
  return (
    <View className="gap-pv-seam">
      {sections.map((section, index) => (
        <InfoDisclosure
          key={section.id}
          section={section}
          first={index === 0}
          last={index === sections.length - 1}
        />
      ))}
    </View>
  );
}

/** 읽지 못했다는 말과 다시 시도 단추. */
function FailedNote({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View className="flex-row flex-wrap items-center gap-x-3">
      <Sentence className="shrink text-xs text-muted">{text}</Sentence>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="다시 시도"
        onPress={onRetry}
        className="min-h-12 min-w-12 justify-center"
      >
        <Text className="text-sm font-pinvi-semibold text-ink underline">다시 시도</Text>
      </Pressable>
    </View>
  );
}

/** 지도에 그린 구역의 뜻. 일정 목록에서 열어 지도가 없거나 아직 읽는 중이면 아무 말도 하지 않는다. */
function ZoneNote() {
  const note = useHeritageZones(({ shown, map }) => (map ? shown : null));
  if (!note) return null;
  return note.lines ? (
    <Sentence className="text-xs text-muted">{zoneLegend(note.lines)}</Sentence>
  ) : (
    <FailedNote text={ZONES_FAILED_TEXT} onRetry={note.retry} />
  );
}

/** 상세를 연 동안 국가유산 구역을 지도에 그린다. 화면에는 아무것도 없다. */
export function HeritageZonesOnMap({ card }: { card: FeatureDetailCard | null | undefined }) {
  useShowHeritageZones(card);
  return null;
}

/** 상세의 맨 위. 알릴 것이 없으면 아무것도 그리지 않는다. */
export function SafetyNotices({
  card,
  alertCheck,
}: {
  card: FeatureDetailCard | null | undefined;
  alertCheck: AlertCheck | null | undefined;
}) {
  const safety = useFeatureSafety(card?.safety_available ? card.feature_id : null);
  const { unread, loading, retry } = safety;
  const sections = [...(alertCheck ? [alertCheckSection(alertCheck)] : []), ...safety.sections];
  if (!sections.length && !unread && !loading) return null;
  return (
    <View testID="safety-notices" className="gap-2">
      {sections.length || unread ? (
        <Text accessibilityRole="header" className="text-base font-pinvi-semibold text-ink">
          출발 전 확인
        </Text>
      ) : null}
      <Disclosures sections={sections} />
      {loading ? (
        <Sentence className="text-xs text-muted">{SAFETY_LOADING_TEXT}</Sentence>
      ) : unread ? (
        <FailedNote text={unread} onRetry={retry} />
      ) : null}
    </View>
  );
}

/** 장소의 시군구에 발효 중인 산사태 예보. 읽지 못했으면 그렇다고 적는다. 안전하다는 말은 쓰지 않는다. */
export function LandslideNotice({ card }: { card: FeatureDetailCard | null | undefined }) {
  const { danger, warning, muted } = usePalette();
  const id = card?.landslide_notice_available ? card.feature_id : null;
  const query = useQuery({
    queryKey: ['feature', 'landslide', id],
    queryFn: ({ signal }) => featureApi(apiClient).landslideNotice(id!, { signal }),
    enabled: id !== null,
    staleTime: 60_000,
    refetchInterval: ({ state }) => (isOff(state.error) ? false : 5 * 60_000),
    retry: false,
  });
  const { data } = query;
  if (isOff(query.error) || (!data && !query.isError)) return null;
  const notices = data?.notices ?? [];
  const status = query.isError ? (notices.length ? 'stale' : 'unknown') : data!.status;
  const note = notices.length ? LANDSLIDE_NOTES[status] : landslideUnknownText(status);
  if (!notices.length && !note) return null;
  return (
    <View
      testID="landslide-notice"
      className="gap-2 rounded-pv-option bg-surface-soft px-4 pt-3 pb-1"
    >
      {notices.map((notice, index) => {
        const high = notice.level === 'warning';
        const Icon = high ? TriangleAlert : CircleAlert;
        return (
          <View key={`${notice.issuer}|${notice.kind}`} className="flex-row items-start gap-3">
            <Icon size={20} color={high ? danger : warning} />
            <View className="flex-1">
              <Sentence className="font-pinvi-semibold text-ink">
                {`산사태 ${notice.kind} ${notice.issuer} 발령`}
              </Sentence>
              <Sentence className="text-xs text-muted">
                {landslideTimeLine(notice, index === 0 ? (data?.as_of ?? null) : undefined)}
              </Sentence>
            </View>
          </View>
        );
      })}
      {note ? (
        <View className="flex-row items-start gap-3">
          {notices.length ? null : <CircleQuestionMark size={20} color={muted} />}
          <Sentence className="flex-1 text-xs text-muted">{note}</Sentence>
        </View>
      ) : null}
      <FactLink label="산사태정보시스템에서 보기" url={LANDSLIDE_SITE_URL} />
    </View>
  );
}

/** 선정된 사실 한 줄씩(100대 명산, 백년가게). */
export function PlacePicks({ picks }: { picks: PlacePick[] | undefined }) {
  const { ink } = usePalette();
  return (
    <>
      {picks?.map((pick) => (
        <View key={pick.title} className="-my-1 min-h-12 flex-row items-center gap-2">
          <PickIcon color={ink} size={18} />
          <View className="flex-1">
            <Text className="font-pinvi-semibold text-ink">{pick.title}</Text>
            <Sentence className="text-xs text-muted">{pick.line}</Sentence>
          </View>
        </View>
      ))}
    </>
  );
}

/** 이용 안내 아래의 접힌 자료. */
export function InfoSections({ sections }: { sections: InfoSection[] | undefined }) {
  if (!sections?.length) return null;
  return (
    <View testID="info-sections" className="border-t border-hairline pt-3">
      <Disclosures sections={sections} />
    </View>
  );
}

/** 한국민족문화대백과사전의 글. */
export function PlaceEncyclopedia({ article }: { article: PlaceArticle | null | undefined }) {
  if (!article) return null;
  return (
    <View testID="place-encyclopedia" className="border-t border-hairline pt-3">
      <View className="gap-1 border-l-2 border-hairline pl-3">
        <Text accessibilityRole="header" className="text-base font-pinvi-semibold text-ink">
          {article.headword}
        </Text>
        {article.meta ? <Sentence className="text-muted">{article.meta}</Sentence> : null}
        <LongText>{article.text}</LongText>
        {article.url ? <FactLink label="한국민족문화대백과사전 원문" url={article.url} /> : null}
        <Sentence className="text-xs text-muted">{`출처: ${article.citation}`}</Sentence>
      </View>
    </View>
  );
}

/** 여행 일정의 장소 줄에 붙는 표시. */
export function SafetySigns({
  signs,
  selected,
}: {
  signs: SafetySign[] | undefined;
  selected: boolean;
}) {
  const { ink, onSelected, warning } = usePalette();
  if (!signs?.length) return null;
  return (
    <View testID="safety-signs" className="mt-1 gap-1">
      {signs.map((sign) => {
        const Icon = signIcon(sign.kind);
        const warn = sign.tone === 'warn';
        return (
          <View key={sign.kind} className="flex-row items-start gap-1">
            <View className="pt-0.5">
              <Icon size={15} color={selected ? onSelected : warn ? warning : ink} />
            </View>
            <Sentence
              className={`shrink font-pinvi-semibold ${selected ? 'text-pv-on-selected' : warn ? 'text-warning-text' : 'text-body'}`}
            >
              {sign.text}
            </Sentence>
          </View>
        );
      })}
    </View>
  );
}

/** 여행 일정에서 오늘(없으면 그 뒤의 첫 날) 아래에만 보인다. 장소마다 되풀이하지 않는다. */
export function DayAlertCheck({
  check,
  ...rest
}: {
  check: AlertCheck | null | undefined;
  days: TripView['days'];
  dayIndex: number;
}) {
  return check ? <DayAlertCheckToday check={check} {...rest} /> : null;
}

function DayAlertCheckToday({
  check,
  days,
  dayIndex,
}: {
  check: AlertCheck;
  days: TripView['days'];
  dayIndex: number;
}) {
  const today = kstDate(useMinuteNow());
  return alertCheckDay(days, today) === dayIndex ? <AlertCheckNotice check={check} /> : null;
}

/** 특보를 확인하지 못했다는 한 줄. */
export function AlertCheckNotice({ check }: { check: AlertCheck | null | undefined }) {
  const { warning } = usePalette();
  if (!check) return null;
  return (
    <View
      testID="alert-check-notice"
      className="mb-2 flex-row items-start gap-2 rounded-pv-option bg-surface-soft px-4 py-3"
    >
      <CircleQuestionMark size={20} color={warning} />
      <View className="flex-1">
        <Sentence className="font-pinvi-semibold text-ink">{ALERT_CHECK_TITLE}</Sentence>
        <Sentence className="text-xs text-muted">{alertCheckLine(check)}</Sentence>
      </View>
    </View>
  );
}
