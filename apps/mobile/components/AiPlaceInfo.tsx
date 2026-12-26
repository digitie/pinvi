import { useEffect, useRef, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { safeExternalUrl } from '@pinvi/domain';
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

function usePublication(path: string) {
  const [result, setResult] = useState<AiResult>();
  const [posting, setPosting] = useState(false);
  const [failed, setFailed] = useState(false);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = AppState.currentState !== 'background';
    let current: AbortController | undefined;
    let waiting = false;
    let sending = false;
    async function load(post = false) {
      if (!active || sending) return;
      clearTimeout(timer);
      current?.abort();
      const request = new AbortController();
      current = request;
      if (post) {
        sending = true;
        setPosting(true);
        setFailed(false);
      }
      try {
        const next = await readPlace(path, post, request.signal);
        if (request.signal.aborted) return;
        waiting = next.status === 'pending' || next.refreshing;
        setResult((old) =>
          waiting && !next.data && old?.data ? { ...next, data: old.data } : next,
        );
        setFailed(next.status === 'failed');
      } catch (error) {
        if (request.signal.aborted) return;
        if (
          post &&
          error &&
          typeof error === 'object' &&
          'status' in error &&
          error.status === 403
        ) {
          setFailed(true);
          setResult((old) => (old ? { ...old, refreshable: [] } : old));
        } else if (
          error &&
          typeof error === 'object' &&
          'status' in error &&
          [401, 403, 404, 410].includes(Number(error.status))
        ) {
          waiting = false;
          setResult(undefined);
        } else if (post) {
          setFailed(true);
        }
      } finally {
        if (!request.signal.aborted) {
          if (post) {
            sending = false;
            setPosting(false);
          }
          if (active && waiting) timer = setTimeout(() => void load(), 5000);
        }
      }
    }
    refresh.current = () => void load(true);
    const subscription = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      if (active) void load();
      else clearTimeout(timer);
    });
    void load();
    return () => {
      subscription.remove();
      current?.abort();
      clearTimeout(timer);
    };
  }, [path]);
  return { result, posting, failed, refresh: () => refresh.current() };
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

export function AiPlaceInfo({ tripId, poiId, date, hasHours, hasWebsite, canEdit }: Props) {
  const path =
    '/trips/' + encodeURIComponent(tripId) + '/pois/' + encodeURIComponent(poiId) + '/ai-info';
  const { result, posting, failed, refresh } = usePublication(path);
  const today = koreaDay(Number(useMinuteNow()));
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [photo, setPhoto] = useState<string>();
  const trigger = useRef<{ focus(): void } | null>(null);
  const data = result?.data;
  if (!data) return null;
  const day = date || today;
  const museum = ['museum', 'gallery'].includes(data.category);
  const notices = data.notices.filter((n) => overlaps(n, day));
  const closed = notices.some((n) => n.closure_scope === 'full');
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
  const matches = (e: Exhibition) =>
    Boolean(e.permanent || (e.start_date && e.end_date)) && overlaps(e, day);
  const current = events.filter(matches);
  const ordered = [...current, ...events.filter((e) => !matches(e))];
  const detail = events.find((e) => e.id === selected);
  const pictures = data.photos.filter(
    (p) => p.url.startsWith('/api/v1/') || safeExternalUrl(p.url),
  );
  const preview = pictures.find((p) => p.id === photo);
  const close = () => {
    if (preview) setPhoto(undefined);
    else setSelected(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const sources = (ids: string[]) =>
    data.sources
      .filter((s) => ids.includes(s.id))
      .map((s) => <View key={s.id}>{external('출처 · ' + s.title, s.url)}</View>);
  const images = (ids: string[], limit?: number) =>
    pictures
      .filter((p) => ids.includes(p.id))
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
          {sources([p.source_id])}
        </View>
      ));
  const v = data.visit;
  const visit = join(
    !hasHours ? v.hours : null,
    v.closed_days && '휴무 ' + v.closed_days,
    v.break_time && '휴게 ' + v.break_time,
    v.last_order && '마지막 주문 ' + v.last_order,
    v.last_entry && '입장 마감 ' + v.last_entry,
    v.admission && '입장료 ' + v.admission,
    v.parking && '주차 ' + v.parking,
  );
  const menus = [...data.menus].sort((a, b) => Number(b.featured) - Number(a.featured));
  const busy = posting || result.refreshing || result.status === 'pending';
  const refreshable = canEdit ? result.refreshable : [];
  if (
    !museum &&
    !visit &&
    !(data.homepage && !hasWebsite) &&
    ![menus, notices, data.reservations, data.family, data.reviews, refreshable].some(
      (items) => items.length,
    ) &&
    !pictures.some((p) => p.kind.startsWith('menu'))
  )
    return null;
  return (
    <View className="mt-4 gap-3 border-t border-hairline pt-4">
      <Heading>AI 추가 정보</Heading>
      <Muted>
        {koreaDay(Date.parse(data.checked_at))} 확인 · {day} {date ? '방문 기준' : '기준'}
      </Muted>
      {notices.map((n) => (
        <View key={n.text} className="rounded-lg border border-hairline p-3">
          <Text className="font-bold text-ink">{n.text}</Text>
          <Muted>{join(n.start_date, n.end_date ? '~ ' + n.end_date : '공식 안내 확인')}</Muted>
          {sources(n.source_ids)}
        </View>
      ))}
      {!!notices.length && status('notices')}
      {data.homepage && !hasWebsite && (
        <View>
          {external(
            join(
              data.homepage.scope === 'brand' ? '브랜드 홈페이지' : '공식 홈페이지',
              data.homepage.title,
              data.homepage.operator,
            ),
            data.homepage.url,
          )}
          {sources(data.homepage.source_ids)}
          {status('homepage')}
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
            {sources(r.source_ids)}
          </View>
        ))}
      {!closed && !!data.reservations.length && status('reservations')}
      {visit ? (
        <View>
          <Body>{visit}</Body>
          {sources(v.source_ids)}
          {status('visit')}
        </View>
      ) : null}
      {museum ? (
        closed ? null : (
          <View className="gap-3">
            <Heading>
              {current.length
                ? '전시·행사 ' + current.length + '건'
                : '해당 날짜에 확인된 전시 없음'}
            </Heading>
            {status('exhibitions')}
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
                    onPress={(event) => {
                      trigger.current =
                        typeof event.currentTarget === 'number' ? null : event.currentTarget;
                      setSelected(e.id);
                    }}
                    className="gap-1 py-3"
                  >
                    <Text className="font-bold text-ink">{e.title} ›</Text>
                    <Muted>
                      {join(period(e), e.venue, e.admission, e.booking_url && '예매처 안내')}
                    </Muted>
                  </Pressable>
                </View>
              ))}
          </View>
        )
      ) : (
        <>
          {images(
            pictures
              .filter(
                (p) =>
                  ['menu', 'menu_board', 'menu_photo'].includes(p.kind) &&
                  !menus.some((m) => m.photo_ids.includes(p.id)),
              )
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
              {sources(m.source_ids)}
            </View>
          ))}
          {!!menus.length && status('menus')}
          {(['family', 'reviews'] as const).map((key) =>
            data[key].length ? (
              <View key={key}>
                <Heading>{key === 'family' ? '아이와 함께' : '후기 요약'}</Heading>
                {status(key)}
                {data[key].slice(0, key === 'reviews' ? 3 : undefined).map((item) => (
                  <View key={item.text}>
                    <Body>{join(menus.find((m) => m.id === item.menu_id)?.name, item.text)}</Body>
                    {sources(item.source_ids)}
                  </View>
                ))}
              </View>
            ) : null,
          )}
        </>
      )}
      {!!pictures.length && (!museum || !closed) && status('photos')}
      {failed && <Muted>업데이트하지 못했습니다. 이전 정보를 표시합니다.</Muted>}
      {busy ? (
        <Muted>업데이트 중</Muted>
      ) : refreshable.length ? (
        <View className="gap-2">
          <Muted>{refreshable.map((key) => labels[key] ?? key).join(', ')}</Muted>
          <Button label="장소 정보 업데이트" onPress={refresh} />
        </View>
      ) : null}
      {(preview || detail) && (
        <Modal onRequestClose={close} animationType="slide">
          <SafeAreaView className="flex-1 bg-canvas p-4">
            <Button
              label={preview ? '사진 닫기' : '목록으로'}
              onPress={close}
              variant="secondary"
            />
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
                    {sources(detail.source_ids)}
                  </View>
                </ScrollView>
              )
            )}
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}
