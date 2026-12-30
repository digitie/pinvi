import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Alert } from '../lib/alert';
import { ScreenArea } from './ScreenArea';
import { usePalette } from '../lib/theme';
import { BookOpen, Flag, Sparkles } from 'lucide-react-native';
import { GuideRows } from './VisitGuide';
import {
  aiReferences,
  compactAiHours,
  safeExternalUrl,
  visitCoverage,
  type VisitGuideRow,
} from '@pinvi/domain';
import { subscribePlaceAi, useMinuteNow } from '@pinvi/hooks';
import { readManagedPhoto } from '../lib/api';
import {
  reportPlace,
  type ReportField,
  koreaDay,
  overlaps,
  readPlace,
  type AiResult,
  type PlaceData,
} from '../lib/aiPlace';
import { Body, Button, Heading, Muted } from './ui';

interface Props {
  canEdit: boolean;
  tripId: string;
  poiId: string;
  poiVersion: number;
  onConflict: () => void;
  date?: string | null;
  coverage?: ReturnType<typeof visitCoverage>;
  sourceMenus?: string[];
  exceptions?: string[];
  userUrl?: string | null;
}

interface Publication {
  result?: AiResult;
  posting: boolean;
  failed: boolean;
  readError?: boolean;
  conflict?: boolean;
}
type PublicationAction =
  | { type: 'start' | 'denied' | 'unavailable' | 'failed' | 'readError' | 'conflict' }
  | { type: 'received'; result: AiResult };
const emptyPublication: Publication = { posting: false, failed: false };
function deferredUntil(result?: AiResult) {
  const time = result?.deferred_until ? Date.parse(result.deferred_until) : 0;
  return time > Date.now() ? time : 0;
}

function inProgress(result?: AiResult) {
  return result?.status === 'pending' || !!result?.refreshing;
}

function publicationReducer(state: Publication, action: PublicationAction): Publication {
  switch (action.type) {
    case 'start':
      return { ...state, posting: true, failed: false };
    case 'conflict':
      return { ...emptyPublication, conflict: true };
    case 'failed':
      return { ...state, posting: false, failed: true };
    case 'unavailable':
      return { ...emptyPublication, readError: true };
    case 'readError':
      return { ...state, readError: true };
    case 'denied':
      return {
        posting: false,
        failed: true,
        result: state.result ? { ...state.result, can_start: false, refreshable: [] } : undefined,
      };
    case 'received': {
      const next = action.result;
      const retain = (inProgress(next) || deferredUntil(next)) && !next.data && state.result?.data;
      return {
        posting: false,
        failed: false,
        result: retain ? { ...next, data: retain } : next,
      };
    }
  }
}

function usePublication(tripId: string, path: string, poiVersion: number, onConflict: () => void) {
  const key = path + '@' + poiVersion;
  const [snapshot, setSnapshot] = useState({ key, state: emptyPublication });
  if (snapshot.key !== key) setSnapshot({ key, state: emptyPublication });
  const refresh = useRef<(key: string, consent: boolean) => void>(() => {});
  useEffect(() => {
    const watcher = watchPublication(tripId, path, poiVersion, (action) => {
      setSnapshot((prev) =>
        prev.key === key ? { key, state: publicationReducer(prev.state, action) } : prev,
      );
      if (action.type === 'conflict') onConflict();
    });
    // 이전 동의창에서 뒤늦게 전달된 클릭을 새 버전에 적용하지 않는다.
    refresh.current = (source, consent) => {
      if (source === key) watcher.refresh(consent);
    };
    return watcher.dispose;
  }, [tripId, path, poiVersion, key, onConflict]);
  const { state } = snapshot;
  const resumeAt = deferredUntil(state.result);
  return {
    ...state,
    key,
    resumeAt,
    busy: !resumeAt && (state.posting || inProgress(state.result)),
    refresh: (consent: boolean) => refresh.current(key, consent),
  };
}

function external(label: string, url?: string | null) {
  const href =
    label === '예약처' && url && /^tel:[+]?[0-9-]{3,20}$/.test(url) ? url : safeExternalUrl(url);
  return href ? (
    <Text
      accessibilityRole="link"
      className="py-2 text-sm text-body underline"
      onPress={() => void Linking.openURL(href).catch(() => Alert.alert('링크를 열 수 없습니다.'))}
    >
      {label} ↗
    </Text>
  ) : null;
}
function join(...parts: (string | null | undefined)[]) {
  return parts.filter(Boolean).join(' · ');
}
type Exhibition = PlaceData['exhibitions'][number];
function period(item: Exhibition) {
  return item.permanent
    ? '상설'
    : !item.start_date || !item.end_date
      ? join(
          item.start_date && item.start_date + '부터',
          item.end_date && item.end_date + '까지',
          '일정 확인 필요',
        )
      : (item.start_date ?? '시작일 미확인') + ' ~ ' + (item.end_date ?? '종료일 미확인');
}
const statusLabel = {
  required: '예약 필수',
  optional: '예약 가능',
  unavailable: '예약 불가',
  unknown: '예약 여부 미확인',
};
const labels: Record<string, string> = {
  menus: '메뉴',
  reservations: '예약',
  homepage: '홈페이지',
  visit: '방문 정보',
  tips: '알아두면 좋은 점',
  family: '아이 동반',
  reviews: '후기',
  notices: '공지',
  exhibitions: '전시·행사',
  photos: '사진',
};

function PlaceImage({ url, alt, large = false }: { url: string; alt: string; large?: boolean }) {
  const [uri, setUri] = useState(() => safeExternalUrl(url));
  useEffect(() => {
    if (!url.startsWith('/api/v1/')) return;
    const request = new AbortController();
    void readManagedPhoto(url, request.signal)
      .then((value) => {
        if (!request.signal.aborted) setUri(value);
      })
      .catch(() => {});
    return () => request.abort();
  }, [url]);
  return uri ? (
    <Image
      className={large ? 'flex-1' : 'h-48 w-full rounded-lg'}
      resizeMode="contain"
      source={{ uri }}
      accessibilityLabel={alt}
    />
  ) : null;
}
function FieldStatus({
  field,
  data,
  path,
  today,
}: {
  field: ReportField;
  data: PlaceData;
  path: string;
  today: string;
}) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const stamp = data.checked_fields[field];
  const date = stamp && Number.isFinite(Date.parse(stamp)) ? koreaDay(Date.parse(stamp)) : null;
  const age = date ? Math.round((Date.parse(today) - Date.parse(date)) / 86400000) : 0;
  const label = labels[field];
  async function submit() {
    setState('sending');
    try {
      await reportPlace(path, field, data.checked_at);
      setState('done');
    } catch {
      setState('error');
    }
  }
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {date && (
        <Muted>
          {label} · {date} 확인 ({age > 0 ? age + '일 전' : '오늘'})
        </Muted>
      )}
      {state === 'done' ? (
        <Muted>{label} 신고 접수 완료</Muted>
      ) : (
        <Text
          accessibilityRole="button"
          disabled={state === 'sending'}
          className="py-2 text-sm text-muted underline"
          onPress={() => void submit()}
        >
          {label}{' '}
          {state === 'sending' ? '신고 중' : state === 'error' ? '신고 다시 시도' : '오류 신고'}
        </Text>
      )}
    </View>
  );
}

function Confidence({ score }: { score?: number | null }) {
  return <Muted>AI 신뢰도 {score == null ? '미평가' : score + '/5'}</Muted>;
}
function researchLinks(data: PlaceData, references: ReturnType<typeof aiReferences>) {
  const byUrl = new Map(
    references.links.map((link) => [
      link.url,
      { ...link, fields: new Set<ReportField>(link.fields) },
    ]),
  );
  const sources = new Map(data.sources.map((source) => [source.id, source]));
  for (const tip of data.tips) {
    for (const id of tip.source_ids) {
      const source = sources.get(id);
      const url = safeExternalUrl(source?.url);
      if (!source || !url) continue;
      const entry = byUrl.get(url) ?? { title: source.title, url, fields: new Set<ReportField>() };
      entry.fields.add('tips');
      byUrl.set(url, entry);
    }
  }
  return Array.from(byUrl.values());
}

function ResearchHeading({
  data,
  references,
  visitLabels,
  action,
}: {
  data: PlaceData;
  references: ReturnType<typeof aiReferences>;
  visitLabels: string[];
  action: (field: ReportField) => ReactNode;
}) {
  const palette = usePalette();
  const [panel, setPanel] = useState<'sources' | 'report' | null>(null);
  const fields: ReportField[] = [...references.fields];
  if (data.tips.length) fields.push('tips');
  const links = researchLinks(data, references);
  const controls = [
    { id: 'sources', label: '출처 보기', Icon: BookOpen, count: links.length },
    { id: 'report', label: '정보 오류 신고', Icon: Flag, count: fields.length },
  ] as const;
  return (
    <View>
      <View className="flex-row items-center">
        <View className="min-w-0 flex-1 flex-row flex-wrap gap-x-2">
          <Confidence score={data.confidence} />
          <Muted>{koreaDay(Date.parse(data.checked_at))} 확인</Muted>
        </View>
        {controls.map(
          ({ id, label, Icon, count }) =>
            count > 0 && (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ expanded: panel === id }}
                className="h-12 w-12 items-center justify-center"
                onPress={() => setPanel(panel === id ? null : id)}
              >
                <Icon color={panel === id ? palette.accent : palette.muted} size={18} />
              </Pressable>
            ),
        )}
      </View>
      <Body>
        {fields.length
          ? '보강 항목 · ' +
            fields
              .flatMap((field) => (field === 'visit' ? visitLabels : [labels[field]]))
              .join(', ')
          : '표시 중인 보강 항목이 없습니다.'}
      </Body>
      {data.confidence === 1 && <Muted>근거가 부족해요. 방문 전 공식 안내를 확인해 주세요.</Muted>}
      {panel === 'sources' &&
        links.map((source) => (
          <View className="mt-2" key={source.url}>
            <Muted>{Array.from(source.fields, (field) => labels[field]).join(' · ')}</Muted>
            {external(source.title, source.url)}
          </View>
        ))}
      <View style={{ display: panel === 'report' ? 'flex' : 'none' }}>{fields.map(action)}</View>
    </View>
  );
}

function InfoButton({
  busy,
  deferred,
  children,
}: {
  busy: boolean;
  deferred: boolean;
  children: ReactNode;
}) {
  const palette = usePalette();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="AI 보강 정보"
        accessibilityState={{ expanded: open, busy }}
        accessibilityLiveRegion="polite"
        className="min-h-[48px] min-w-[48px] flex-row items-center justify-center gap-1 rounded-full bg-surface-soft px-2 active:bg-surface-strong"
        onPress={() => setOpen(true)}
      >
        {deferred ? (
          <Text className="text-xs font-semibold text-muted">AI 보강 대기</Text>
        ) : busy ? (
          <>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text className="text-xs font-semibold text-pv-accent">AI 보강 중</Text>
          </>
        ) : (
          <Sparkles color={palette.muted} size={20} />
        )}
      </Pressable>
      {open && (
        <Modal onRequestClose={close} animationType="slide">
          <ScreenArea style={{ padding: 16 }}>
            <View className="flex-row items-center justify-between">
              <Heading>AI 보강 정보</Heading>
              <Button label="닫기" onPress={close} variant="secondary" />
            </View>
            <ScrollView>{children}</ScrollView>
          </ScreenArea>
        </Modal>
      )}
    </>
  );
}

function visitRows(
  v: PlaceData['visit'],
  coverage: ReturnType<typeof visitCoverage>,
  exceptions: string[],
) {
  const schedule: VisitGuideRow[] = [];
  const guide: VisitGuideRow[] = [];
  function add(rows: VisitGuideRow[], key: string, label: string, value?: string | null) {
    if (value?.trim()) rows.push({ key, label, lines: [value.trim()] });
  }
  if (!coverage.hours) add(schedule, 'hours', '영업시간', compactAiHours(v.hours));
  if (!coverage.closed_days) add(schedule, 'closed_days', '휴무일', v.closed_days);
  const shownExceptions = new Set(exceptions);
  const extra = [...new Set(v.hours_exceptions)].filter(
    (line) => line.trim() && !shownExceptions.has(line),
  );
  if (extra.length) schedule.push({ key: 'exceptions', label: '예외일', lines: extra });
  add(schedule, 'break_time', '휴게시간', v.break_time);
  add(schedule, 'last_order', '마지막 주문', v.last_order);
  add(schedule, 'last_entry', '입장 마감', v.last_entry);
  if (!coverage.admission) add(guide, 'fees', '요금', v.admission);
  if (!coverage.parking && !coverage.parkingFees.includes(v.parking?.trim() ?? ''))
    add(guide, 'parking', '주차', v.parking);
  return { schedule, guide };
}

function categoryContent(raw: PlaceData, sourceMenus: string[], closed: boolean, today: string) {
  const museum = ['museum', 'gallery'].includes(raw.category);
  const food = raw.category === 'restaurant' || raw.category === 'cafe';
  const names = new Set(sourceMenus.map((name) => name.trim()));
  const menus = food
    ? raw.menus.filter((menu) => {
        const name = menu.name.trim();
        if (!name || names.has(name)) return false;
        names.add(name);
        return true;
      })
    : [];
  const exhibitions =
    museum && !closed ? raw.exhibitions.filter((e) => !e.end_date || e.end_date >= today) : [];
  const photoIds = new Set((museum ? exhibitions : menus).flatMap((item) => item.photo_ids));
  const photos = raw.photos.filter(
    (p) =>
      (photoIds.has(p.id) || (food && ['menu', 'menu_board', 'menu_photo'].includes(p.kind))) &&
      (p.url.startsWith('/api/v1/') || safeExternalUrl(p.url)),
  );
  return { menus, photos, exhibitions };
}

export function useAiPlaceInfo({
  tripId,
  poiId,
  poiVersion,
  onConflict,
  date,
  canEdit,
  coverage = visitCoverage(null),
  sourceMenus = [],
  exceptions = [],
  userUrl,
}: Props) {
  const path =
    '/trips/' + encodeURIComponent(tripId) + '/pois/' + encodeURIComponent(poiId) + '/ai-info';
  const { key, ...publication } = usePublication(tripId, path, poiVersion, onConflict);
  const today = koreaDay(Number(useMinuteNow()));
  const day = date || today;
  const raw = publication.result?.data;
  const controls = <RefreshStatus {...publication} canEdit={canEdit} />;
  if (!raw)
    return {
      action: (
        <InfoButton key={key} busy={publication.busy} deferred={!!publication.resumeAt}>
          {!publication.result && !publication.readError && !publication.conflict && (
            <Muted>불러오는 중</Muted>
          )}
          {controls}
        </InfoButton>
      ),
      schedule: [],
      website: null,
      guide: null,
    };

  const { schedule, guide } = visitRows(raw.visit, coverage, exceptions);
  const visitLabels = [...schedule, ...guide].map((row) => row.label);
  const notices = raw.notices.filter((n) => overlaps(n, day));
  const closed = notices.some((n) => n.closure_scope === 'full');
  const website =
    coverage.homepage || raw.homepage?.url === userUrl ? null : safeExternalUrl(raw.homepage?.url);
  const data = {
    ...raw,
    notices,
    ...categoryContent(raw, sourceMenus, closed, today),
    reservations: coverage.reservations || closed ? [] : raw.reservations,
  };
  const references = aiReferences(data, {
    notices,
    homepage: !!website,
    visit: !!visitLabels.length,
    museum: data.exhibitions.length > 0,
    closed,
  });
  const hasGuide =
    guide.length ||
    data.tips.length ||
    references.fields.some((field) => field !== 'visit' && field !== 'homepage');
  return {
    action: (
      <InfoButton key={key} busy={publication.busy} deferred={!!publication.resumeAt}>
        <ResearchHeading
          data={data}
          references={references}
          visitLabels={visitLabels}
          action={(field) => (
            <FieldStatus
              key={field + data.checked_at}
              path={path}
              data={data}
              field={field}
              today={today}
            />
          )}
        />
        {controls}
      </InfoButton>
    ),
    schedule,
    website,
    guide: hasGuide ? (
      <>
        <GuideRows rows={guide} />
        <PlaceContent key={key} data={data} day={day} />
      </>
    ) : null,
  };
}

function PlaceContent({ data, day }: SectionProps & { day: string }) {
  const [selected, setSelected] = useState<string>();
  const [photo, setPhoto] = useState<string>();
  const trigger = useRef<{ focus(): void } | null>(null);
  const { exhibitions: events, photos: pictures } = data;
  const detail = events.find((e) => e.id === selected);
  const preview = pictures.find((p) => p.id === photo);
  const close = () => {
    if (preview) setPhoto(undefined);
    else setSelected(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const images = (ids: string[], limit?: number) => {
    const wanted = new Set(ids);
    return pictures
      .filter((p) => wanted.has(p.id))
      .slice(0, limit)
      .map((p) => (
        <View key={p.id}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={p.alt + ' 확대'}
            onPress={(event) => {
              if (!detail)
                trigger.current =
                  typeof event.currentTarget === 'number' ? null : event.currentTarget;
              setPhoto(p.id);
            }}
          >
            <PlaceImage key={p.url} url={p.url} alt={p.alt} />
          </Pressable>
        </View>
      ));
  };

  return (
    <>
      <VisitInfo data={data} />
      {events.length > 0 && (
        <ExhibitionList
          day={day}
          events={events}
          images={images}
          onSelect={(id, target) => {
            trigger.current = target;
            setSelected(id);
          }}
        />
      )}
      {(data.category === 'restaurant' || data.category === 'cafe') && (
        <FoodInfo data={data} pictures={pictures} images={images} />
      )}
      <PlaceNotes data={data} />
      <PlacePreview preview={preview} detail={detail} close={close} images={images} />
    </>
  );
}

interface SectionProps {
  data: PlaceData;
}
function VisitInfo({ data }: SectionProps) {
  return (
    <>
      {data.notices.map((n) => (
        <View key={n.text} className="gap-0.5">
          <Text className="font-bold text-ink">{n.text}</Text>
          <Muted>{join(n.start_date, n.end_date ? '~ ' + n.end_date : '공식 안내 확인')}</Muted>
        </View>
      ))}
      {!!data.reservations.length && <Text className="text-sm font-semibold text-muted">예약</Text>}
      {data.reservations.map((r) => (
        <View key={r.target}>
          <Body>
            {join(
              r.target,
              statusLabel[r.status],
              r.deadline && '마감 ' + r.deadline,
              r.method,
              r.notes,
            )}
          </Body>
          {r.status !== 'unavailable' && external('예약처', r.url)}
        </View>
      ))}
    </>
  );
}
function FoodInfo({
  data,
  images,
  pictures,
}: SectionProps & {
  images: (ids: string[], limit?: number) => ReactNode;
  pictures: PlaceData['photos'];
}) {
  const menus = [...data.menus].sort((a, b) => Number(b.featured) - Number(a.featured));
  const linked = new Set(menus.flatMap((menu) => menu.photo_ids));

  return (
    <>
      {images(
        pictures
          .filter((p) => ['menu', 'menu_board', 'menu_photo'].includes(p.kind) && !linked.has(p.id))
          .map((p) => p.id),
      )}
      {!!menus.length && <Text className="text-sm font-semibold text-muted">메뉴</Text>}
      {menus.map((m, index) => (
        <View key={m.id}>
          <Body>
            {join(
              m.featured ? '대표' : null,
              m.name,
              m.price_krw == null ? null : m.price_krw.toLocaleString('ko-KR') + '원',
            )}
          </Body>
          {index < 4 && images(m.photo_ids, 1)}
        </View>
      ))}
    </>
  );
}
function PlaceNotes({ data }: SectionProps) {
  const names = new Map(data.menus.map((menu) => [menu.id, menu.name]));
  return (
    <>
      {(['tips', 'family', 'reviews'] as const).map((key) =>
        data[key].length ? (
          <View key={key}>
            <Text className="text-xs font-semibold text-muted">
              {key === 'tips' ? '알아두면 좋은 점' : key === 'family' ? '아이와 함께' : '후기 요약'}
            </Text>
            {data[key].slice(0, key === 'reviews' ? 3 : undefined).map((item) => (
              <View key={item.text}>
                <Body>{join(names.get(item.menu_id ?? ''), item.text)}</Body>
              </View>
            ))}
          </View>
        ) : null,
      )}
    </>
  );
}
function PlacePreview({
  preview,
  detail,
  close,
  images,
}: {
  preview?: PlaceData['photos'][number];
  detail?: Exhibition;
  close: () => void;
  images: (ids: string[]) => ReactNode;
}) {
  if (!preview && !detail) return null;
  return (
    <Modal onRequestClose={close} animationType="slide">
      <ScreenArea style={{ padding: 16 }}>
        <Button label={preview ? '사진 닫기' : '목록으로'} onPress={close} variant="secondary" />
        {preview ? (
          <PlaceImage key={preview.url} url={preview.url} alt={preview.alt} large />
        ) : (
          detail && (
            <ScrollView>
              <View className="gap-3 py-4">
                <Heading>{detail.title}</Heading>
                <Muted>{period(detail)}</Muted>
                {images(detail.photo_ids)}
                <Body>{detail.description}</Body>
                <Body>
                  {join(
                    Array.isArray(detail.artists) ? detail.artists.join(', ') : detail.artists,
                    detail.venue,
                    detail.hours,
                    detail.admission,
                    detail.age,
                    detail.duration,
                  )}
                </Body>
                {external('공식 안내', detail.url)}
                {external('예매처', detail.booking_url)}
              </View>
            </ScrollView>
          )
        )}
      </ScreenArea>
    </Modal>
  );
}

function ExhibitionList({
  day,
  events,
  images,
  onSelect,
}: {
  day: string;
  events: Exhibition[];
  images: (ids: string[], limit?: number) => ReactNode;
  onSelect: (id: string, target: { focus(): void } | null) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const matches = (e: Exhibition) =>
    Boolean(e.permanent || (e.start_date && e.end_date)) && overlaps(e, day);
  const current = events.filter(matches);
  const ordered = [...current, ...events.filter((e) => !matches(e))];
  return (
    <View className="gap-3">
      <Text className="text-sm font-semibold text-ink">
        {current.length ? '전시·행사 ' + current.length + '건' : '해당 날짜에 확인된 전시 없음'}
      </Text>
      {!expanded &&
        images(
          current.flatMap((e) => e.photo_ids),
          1,
        )}
      {!!events.length && (
        <Button
          variant="secondary"
          label={expanded ? '목록 접기' : '전시·행사 전체 보기'}
          onPress={() => setExpanded(!expanded)}
        />
      )}
      {expanded &&
        ordered.map((e) => (
          <View key={e.id}>
            {images(e.photo_ids, 1)}
            <Pressable
              accessibilityRole="button"
              onPress={(event) =>
                onSelect(e.id, typeof event.currentTarget === 'number' ? null : event.currentTarget)
              }
              className="gap-1 py-3"
            >
              <Text className="font-bold text-ink">{e.title} ›</Text>
              <Muted>{join(period(e), e.venue, e.admission, e.booking_url && '예매처 안내')}</Muted>
            </Pressable>
          </View>
        ))}
    </View>
  );
}
type RefreshStatusProps = {
  result?: AiResult;
  busy: boolean;
  resumeAt: number;
  canEdit: boolean;
  failed: boolean;
  readError?: boolean;
  conflict?: boolean;
  refresh: (consent: boolean) => void;
};

function refreshMessage({
  result,
  readError,
  failed,
  busy,
  resumeAt,
  conflict,
}: RefreshStatusProps) {
  if (conflict) return '장소 정보가 변경되었습니다. 최신 정보를 확인한 뒤 다시 동의해 주세요.';
  if (resumeAt) {
    const time = new Date(resumeAt + 9 * 3600000).toISOString().slice(11, 16);
    return (
      '월 한도를 모두 사용했습니다. ' +
      koreaDay(resumeAt) +
      ' ' +
      time +
      ' (한국 시간)에 AI 보강을 재개합니다.'
    );
  }
  if (readError) return 'AI 정보를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.';
  if (failed)
    return result?.data
      ? '업데이트하지 못했습니다. 이전 정보를 표시합니다.'
      : '보강 요청을 확인하지 못했습니다.';
  if (result?.notice) return result.notice;
  if (busy) return result?.data ? '업데이트 중' : 'AI로 장소 정보를 검색하고 있습니다.';
  if (result?.status === 'failed') return 'AI 정보를 확인하지 못했습니다.';
  if (result && !result.data) return '아직 AI로 확인한 정보가 없습니다.';
  return null;
}

function refreshAction({ result, canEdit, failed, readError, busy, resumeAt }: RefreshStatusProps) {
  if (!result || !canEdit || busy || resumeAt || readError) return null;
  // 최초·재시도는 can_start, 기존 공개본 갱신은 서버가 허용한 항목으로 판단한다.
  const fields = result.data ? result.refreshable.filter((key) => key !== 'classification') : [];
  if (!result.can_start && !fields.length) return null;
  const retry = failed || result.status === 'failed';
  const label = retry ? '다시 시도' : result.data ? '장소 정보 업데이트' : '장소 AI 보강';
  return { label, fields, needsConsent: result.needs_consent };
}

function RefreshStatus(props: RefreshStatusProps) {
  const { refresh } = props;
  const message = refreshMessage(props);
  const action = refreshAction(props);
  if (!message && !action) return null;
  return (
    <View className="mt-4 gap-2" accessibilityLiveRegion="polite">
      {message && <Muted>{message}</Muted>}
      {action && (
        <>
          {action.fields.length > 0 && (
            <Muted>갱신 대상 · {action.fields.map((key) => labels[key] ?? key).join(', ')}</Muted>
          )}
          <Muted>AI 보강에는 유료 검색을 사용합니다. 월 한도는 2,000회입니다.</Muted>
          {action.needsConsent ? (
            <PinConsent key={action.label} label={action.label} submit={() => refresh(true)} />
          ) : (
            <Button label={action.label} onPress={() => refresh(false)} />
          )}
        </>
      )}
    </View>
  );
}

function PinConsent({ label, submit }: { label: string; submit: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button label={label} onPress={() => setOpen(true)} />;
  return (
    <View className="gap-2">
      <Muted>
        작성자가 동의하면 이 핀의 장소명과 주소(없으면 좌표)만 외부 AI 검색 서비스에 전송합니다.
        개인 메모는 항상 제외합니다.
      </Muted>
      <Button label="동의하고 보강" onPress={submit} />
      <Button label="취소" onPress={() => setOpen(false)} />
    </View>
  );
}

function watchPublication(
  tripId: string,
  path: string,
  poiVersion: number,
  dispatch: (action: PublicationAction) => void,
) {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = AppState.currentState !== 'background';
  let current: AbortController | undefined;
  let waiting = false;
  let resumeAt = 0;
  // 한 달은 타이머의 최대 지연(약 24.8일)보다 길 수 있다.
  function scheduleResume() {
    const delay = resumeAt - Date.now();
    if (delay > 0) timer = setTimeout(scheduleResume, Math.min(delay, 2_147_483_647));
    else void load();
  }
  let sending = false;
  let reloadAfterPost = false;
  async function load(post = false, consent = false) {
    if (cancelled || !active) return;
    // 전송 중 도착한 완료 알림과 앱 복귀는 POST 응답 뒤 한 번의 GET으로 확인한다.
    if (sending) {
      if (!post) reloadAfterPost = true;
      return;
    }
    clearTimeout(timer);
    current?.abort();
    const request = new AbortController();
    current = request;
    if (post) {
      sending = true;
      dispatch({ type: 'start' });
    }
    try {
      const next = await readPlace(path, post, request.signal, consent, poiVersion);
      if (cancelled || request.signal.aborted) return;
      resumeAt = deferredUntil(next);
      waiting = inProgress(next);
      dispatch({ type: 'received', result: next });
    } catch (error) {
      if (cancelled || request.signal.aborted) return;
      const code =
        error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
      if (post && consent && code === 409) {
        // 여행 상세가 새 버전을 제공할 때까지 기존 동의와 예약된 GET을 모두 폐기한다.
        cancelled = true;
        dispatch({ type: 'conflict' });
      } else if (post && code === 403) dispatch({ type: 'denied' });
      else if ([401, 403, 404, 410].includes(code)) {
        waiting = false;
        resumeAt = 0;
        dispatch({ type: 'unavailable' });
      } else if (post) dispatch({ type: 'failed' });
      else {
        waiting = true;
        dispatch({ type: 'readError' });
      }
    } finally {
      if (!cancelled && !request.signal.aborted) {
        sending = false;
        if (reloadAfterPost) {
          reloadAfterPost = false;
          void load();
        } else if (active && resumeAt > Date.now()) scheduleResume();
        else if (active && waiting) timer = setTimeout(() => void load(), 5000);
      }
    }
  }

  const unsubscribe = subscribePlaceAi(tripId, () => void load());
  const subscription = AppState.addEventListener('change', (state) => {
    active = state === 'active';
    if (active) void load();
    else clearTimeout(timer);
  });
  void load();
  return {
    refresh: (consent: boolean) => void load(true, consent),
    dispose() {
      cancelled = true;
      unsubscribe();
      subscription.remove();
      current?.abort();
      clearTimeout(timer);
    },
  };
}
