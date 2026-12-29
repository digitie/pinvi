import { type ReactNode, useReducer, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { ScreenArea } from './ScreenArea';
import { colors } from '@pinvi/design-tokens';
import { BookOpen, Flag } from 'lucide-react-native';
import { aiReferences, compactAiHours, safeExternalUrl } from '@pinvi/domain';
import { useMinuteNow } from '@pinvi/hooks';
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
  date?: string | null;
  hasHours?: boolean;
  hasWebsite?: boolean;
}

interface Publication {
  result?: AiResult;
  posting: boolean;
  failed: boolean;
  readError?: boolean;
}
type PublicationAction =
  | { type: 'start' | 'denied' | 'unavailable' | 'failed' | 'readError' }
  | { type: 'received'; result: AiResult };
const emptyPublication: Publication = { posting: false, failed: false };
function publicationReducer(state: Publication, action: PublicationAction): Publication {
  switch (action.type) {
    case 'start':
      return { ...state, posting: true, failed: false };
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
      const retain =
        (next.refreshing || next.status === 'pending') && !next.data && state.result?.data;
      return {
        posting: false,
        failed: false,
        result: retain ? { ...next, data: retain } : next,
      };
    }
  }
}

function usePublication(path: string) {
  const [state, dispatch] = useReducer(publicationReducer, emptyPublication);
  const refresh = useRef<(consent: boolean) => void>(() => {});
  useEffect(() => {
    const watcher = watchPublication(path, dispatch);
    refresh.current = watcher.refresh;
    return watcher.dispose;
  }, [path]);
  return { ...state, refresh: (consent: boolean) => refresh.current(consent) };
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
  classification: '장소 분류',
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
  const add = (field: ReportField, ids: string[]) => {
    for (const id of ids) {
      const source = sources.get(id);
      const url = safeExternalUrl(source?.url);
      if (!source || !url) continue;
      const entry = byUrl.get(url) ?? { title: source.title, url, fields: new Set<ReportField>() };
      entry.fields.add(field);
      byUrl.set(url, entry);
    }
  };
  if (data.classification) add('classification', data.classification.source_ids);
  for (const tip of data.tips) add('tips', tip.source_ids);
  return Array.from(byUrl.values());
}

function ResearchHeading({
  data,
  references,
  action,
}: {
  data: PlaceData;
  references: ReturnType<typeof aiReferences>;
  action: (field: ReportField) => ReactNode;
}) {
  const [panel, setPanel] = useState<'sources' | 'report' | null>(null);
  const fields: ReportField[] = [...references.fields];
  if (data.classification) fields.push('classification');
  if (data.tips.length) fields.push('tips');
  const links = researchLinks(data, references);
  const controls = [
    { id: 'sources', label: '출처 보기', Icon: BookOpen, count: links.length },
    { id: 'report', label: '정보 오류 신고', Icon: Flag, count: fields.length },
  ] as const;
  return (
    <View>
      <View className="flex-row items-center">
        <View className="min-w-0 flex-1">
          <Heading>AI 추가 정보</Heading>
          <View className="flex-row flex-wrap gap-x-2">
            <Confidence score={data.confidence} />
            <Muted>
              {koreaDay(Date.parse(data.checked_at)).slice(2).replaceAll('-', '.')} 확인
            </Muted>
          </View>
        </View>
        {controls.map(
          ({ id, label, Icon, count }) =>
            count > 0 && (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ expanded: panel === id }}
                className="h-11 w-11 items-center justify-center"
                onPress={() => setPanel(panel === id ? null : id)}
              >
                <Icon color={panel === id ? colors.primary : colors.muted} size={18} />
              </Pressable>
            ),
        )}
      </View>
      {data.classification && (
        <View>
          <Heading>
            AI 분류 {data.classification.applied ? '적용' : '제안'} · {data.classification.label} (
            {data.classification.code}) · 신뢰도 {data.classification.confidence}/5
          </Heading>
          <Muted>{data.classification.reason}</Muted>
        </View>
      )}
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

export function AiPlaceInfo({ tripId, poiId, date, hasHours, hasWebsite, canEdit }: Props) {
  const path =
    '/trips/' + encodeURIComponent(tripId) + '/pois/' + encodeURIComponent(poiId) + '/ai-info';
  const { result, posting, failed, readError, refresh } = usePublication(path);
  const today = koreaDay(Number(useMinuteNow()));

  const [selected, setSelected] = useState<string>();
  const [photo, setPhoto] = useState<string>();
  const trigger = useRef<{ focus(): void } | null>(null);
  const data = result?.data;
  const controls = (
    <RefreshStatus
      result={result}
      canEdit={canEdit}
      posting={posting}
      failed={failed}
      readError={readError}
      refresh={refresh}
    />
  );
  if (!data) return controls;
  const day = date || today;
  const { museum, notices, closed, pictures, visit } = describePlace(data, day, hasHours);
  const status = (field: ReportField) => (
    <FieldStatus
      key={field + data.checked_at}
      path={path}
      data={data}
      field={field}
      today={today}
    />
  );
  const events = closed ? [] : data.exhibitions.filter((e) => !e.end_date || e.end_date >= today);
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
    <View className="mt-4 gap-3 border-t border-hairline pt-4">
      <ResearchHeading
        key={path}
        data={data}
        action={status}
        references={aiReferences(data, {
          notices,
          homepage: !hasWebsite,
          visit: Boolean(visit),
          museum,
          closed,
        })}
      />
      <VisitInfo
        data={data}
        notices={notices}
        closed={closed}
        visit={visit}
        hasWebsite={hasWebsite}
      />
      {museum ? (
        closed ? null : (
          <ExhibitionList
            day={day}
            events={events}
            images={images}
            onSelect={(id, target) => {
              trigger.current = target;
              setSelected(id);
            }}
          />
        )
      ) : (
        data.category !== 'general' && <FoodInfo data={data} pictures={pictures} images={images} />
      )}
      <PlaceNotes data={data} />
      {controls}
      <PlacePreview preview={preview} detail={detail} close={close} images={images} />
    </View>
  );
}

function visitSummary(v: PlaceData['visit'], hasHours?: boolean) {
  return join(
    !hasHours ? compactAiHours(v.hours) : null,
    v.hours_exceptions?.join(' · '),
    v.closed_days && '휴무 ' + v.closed_days,
    v.break_time && '휴게 ' + v.break_time,
    v.last_order && '마지막 주문 ' + v.last_order,
    v.last_entry && '입장 마감 ' + v.last_entry,
    v.admission && '입장료 ' + v.admission,
    v.parking && '주차 ' + v.parking,
  );
}
interface SectionProps {
  data: PlaceData;
}
function VisitInfo({
  data,
  notices,
  closed,
  visit,
  hasWebsite,
}: SectionProps & {
  notices: PlaceData['notices'];
  closed: boolean;
  visit: string;
  hasWebsite?: boolean;
}) {
  return (
    <>
      {' '}
      {notices.map((n) => (
        <View key={n.text} className="rounded-lg border border-hairline p-3">
          <Text className="font-bold text-ink">{n.text}</Text>
          <Muted>{join(n.start_date, n.end_date ? '~ ' + n.end_date : '공식 안내 확인')}</Muted>
        </View>
      ))}
      {data.homepage && !hasWebsite && (
        <View>
          {external(
            data.homepage.scope === 'brand' ? '브랜드 홈페이지' : '공식 홈페이지',
            data.homepage.url,
          )}
        </View>
      )}
      {!closed &&
        data.reservations.map((r) => (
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
      {visit ? (
        <View>
          <Body>{visit}</Body>
        </View>
      ) : null}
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
      {!!menus.length && <Heading>확인한 메뉴</Heading>}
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
            <Heading>
              {key === 'tips' ? '알아두면 좋은 점' : key === 'family' ? '아이와 함께' : '후기 요약'}
            </Heading>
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
      <Heading>
        {current.length ? '전시·행사 ' + current.length + '건' : '해당 날짜에 확인된 전시 없음'}
      </Heading>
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
  posting: boolean;
  canEdit: boolean;
  failed: boolean;
  readError?: boolean;
  refresh: (consent: boolean) => void;
};

function refreshMessage({ result, readError, failed }: RefreshStatusProps, busy: boolean) {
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

function refreshAction({ result, canEdit, failed, readError }: RefreshStatusProps, busy: boolean) {
  if (!result || !canEdit || busy || readError) return null;
  // 최초·재시도는 can_start, 기존 공개본 갱신은 서버가 허용한 항목으로 판단한다.
  const fields = result.data ? result.refreshable : [];
  if (!result.can_start && !fields.length) return null;
  const retry = failed || result.status === 'failed';
  const label = retry ? '다시 시도' : result.data ? '장소 정보 업데이트' : '장소 AI 보강';
  return { label, fields, needsConsent: result.needs_consent };
}

function RefreshStatus(props: RefreshStatusProps) {
  const { result, posting, refresh } = props;
  const busy = posting || result?.refreshing || result?.status === 'pending';
  const message = refreshMessage(props, busy);
  const action = refreshAction(props, busy);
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

function watchPublication(path: string, dispatch: (action: PublicationAction) => void) {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = AppState.currentState !== 'background';
  let current: AbortController | undefined;
  let waiting = false;
  let sending = false;
  async function load(post = false, consent = false) {
    if (cancelled || !active || sending) return;
    clearTimeout(timer);
    current?.abort();
    const request = new AbortController();
    current = request;
    if (post) {
      sending = true;
      dispatch({ type: 'start' });
    }
    try {
      const next = await readPlace(path, post, request.signal, consent);
      if (cancelled || request.signal.aborted) return;
      waiting = next.status === 'pending' || next.refreshing;
      dispatch({ type: 'received', result: next });
    } catch (error) {
      if (cancelled || request.signal.aborted) return;
      const code =
        error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
      if (post && code === 403) dispatch({ type: 'denied' });
      else if ([401, 403, 404, 410].includes(code)) {
        waiting = false;
        dispatch({ type: 'unavailable' });
      } else if (post) dispatch({ type: 'failed' });
      else {
        waiting = true;
        dispatch({ type: 'readError' });
      }
    } finally {
      if (!cancelled && !request.signal.aborted) {
        if (post) {
          sending = false;
        }
        if (active && waiting) timer = setTimeout(() => void load(), 5000);
      }
    }
  }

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
      subscription.remove();
      current?.abort();
      clearTimeout(timer);
    },
  };
}

function describePlace(data: PlaceData, day: string, hasHours?: boolean) {
  const museum = ['museum', 'gallery'].includes(data.category);
  const notices = data.notices.filter((n) => overlaps(n, day));
  const closed = notices.some((n) => n.closure_scope === 'full');
  const pictures = data.photos.filter(
    (p) => p.url.startsWith('/api/v1/') || safeExternalUrl(p.url),
  );
  const visit = visitSummary(data.visit, hasHours);
  return { museum, notices, closed, pictures, visit };
}
