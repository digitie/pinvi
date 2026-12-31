import { useEffect, useRef, useState, type RefObject } from 'react';
import { FlatList, Linking, Modal, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Files, Plus, Search, X } from 'lucide-react-native';
import { AppBar, BarIcon } from '../../components/AppBar';
import { ExtendedFab, FAB_SPACE } from '../../components/ExtendedFab';
import { SegmentedChoice } from '../../components/SegmentedChoice';
import { TripAttachments } from '../../components/TripAttachments';
import { askStopUpload, useBack, useDiscard, type DraftRef } from '../../lib/useBack';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { safeExternalUrl } from '@pinvi/domain';
import type {
  AttachmentLibraryItem,
  AttachmentLibraryPage,
  DownloadUrlResponse,
} from '@pinvi/schemas';
import { FileLibraryRow, type FileAction } from '../../components/FileLibraryRow';
import {
  Button,
  ChipGroup,
  Field,
  Subheading,
  EmptyState,
  ErrorBanner,
  ErrorView,
  Heading,
  Loading,
  Muted,
  Screen,
} from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { mobileConfig } from '../../lib/config';

const LIST_CONTENT = { paddingTop: 8, paddingBottom: FAB_SPACE };

const limit = 100;

// 로그인 토큰은 브라우저에 전달하지 않는다. API가 발급한 임시 프록시 주소만 연다.
function downloadLink(response: DownloadUrlResponse) {
  const href = safeExternalUrl(response.download_url);
  if (!href || !(Date.parse(response.expires_at) > Date.now())) return null;
  const url = new URL(href);
  if (url.origin !== new URL(mobileConfig.apiBaseUrl).origin) return null;
  if (url.protocol !== 'https:' && mobileConfig.buildProfile !== 'local') return null;
  if (url.search || url.hash || !/^\/storage\/downloads\/[\w-]+\.[\w-]+$/.test(url.pathname))
    return null;
  return url.href;
}

export default function FilesScreen() {
  const { user } = useAuth();
  return (
    <Screen scroll={false} contentClassName="px-0! py-0!">
      {user ? <FileLibrary key={user.user_id} userId={user.user_id} /> : <Loading />}
    </Screen>
  );
}

function useFileActions(userId: string, page: number, previousPage: () => void) {
  const client = useQueryClient();
  const [pending, setPending] = useState<{ id: string; action: FileAction } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function remove(id: string) {
    await api.auth.deleteFile(id);
    if (!active.current) return;
    const queryKey = ['my-files', userId, page];
    const updated = client.setQueryData<AttachmentLibraryPage>(
      queryKey,
      (current) =>
        current && {
          ...current,
          items: current.items.filter((item) => item.attachment_id !== id),
          total: Math.max(0, current.total - 1),
        },
    );
    if (updated?.items.length === 0 && page > 1) previousPage();
    else await client.invalidateQueries({ queryKey });
  }

  async function perform(id: string, action: FileAction | null) {
    if (locked.current || !active.current) return;
    if (action === 'delete' && (pending?.action !== 'confirm' || pending.id !== id)) return;
    setError(null);
    setPending(action ? { id, action } : null);
    if (!action || action === 'confirm') return;
    locked.current = true;
    try {
      if (action === 'delete') await remove(id);
      else {
        const href = downloadLink(await api.auth.fileDownloadUrl(id));
        if (!href) throw new Error('유효하지 않은 다운로드 주소');
        if (active.current) await Linking.openURL(href);
      }
    } catch {
      setError(
        action === 'delete'
          ? '삭제하지 못했습니다. 목록을 새로고침한 뒤 다시 시도해 주세요.'
          : '다운로드 링크를 열지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      locked.current = false;
      setPending(null);
    }
  }
  return { pending, perform, error, clearError: () => setError(null) };
}

type FileKind = 'all' | 'document' | 'photo';

function FileFilters({
  query,
  kind,
  onQuery,
  onKind,
  locked,
  total,
  page,
}: {
  query: string;
  kind: FileKind;
  onQuery: (query: string) => void;
  onKind: (kind: FileKind) => void;
  locked: boolean;
  total: number | undefined;
  page: number;
}) {
  const [searching, setSearching] = useState(false);
  const close = () => {
    setSearching(false);
    onQuery('');
  };
  useBack(searching, () => {
    if (!locked) close();
  });
  return (
    <>
      <AppBar title="파일">
        <BarIcon
          icon={searching ? X : Search}
          label={searching ? '검색 닫기' : '파일 검색'}
          expanded={searching}
          disabled={locked}
          onPress={() => {
            if (searching) close();
            else setSearching(true);
          }}
        />
      </AppBar>
      <View className="gap-1 px-4">
        <LibraryHeading total={total} page={page} />
        {searching && (
          <Field
            autoFocus
            editable={!locked}
            label="파일명, 여행 또는 장소 검색"
            value={query}
            onChangeText={onQuery}
          />
        )}
        <ChipGroup
          value={kind}
          options={[
            { value: 'all', label: '전체' },
            { value: 'document', label: '문서' },
            { value: 'photo', label: '사진' },
          ]}
          onChange={(value) => {
            if (!locked) onKind(value);
          }}
        />
      </View>
    </>
  );
}

function filterFiles(items: AttachmentLibraryItem[], kind: FileKind, query: string) {
  const term = query.trim().toLowerCase();
  const visible = items.filter((item) => {
    const photo = item.content_type?.startsWith('image/') ?? false;
    return (
      (kind === 'all' || photo === (kind === 'photo')) &&
      [item.original_filename, item.trip_title, item.poi_label].some((value) =>
        value?.toLowerCase().includes(term),
      )
    );
  });
  const dates = visible.map((item) =>
    item.created_at ? new Date(item.created_at).toLocaleDateString('ko-KR') : null,
  );

  return { visible, dates };
}

function FileLibrary({ userId }: { userId: string }) {
  const [grouping, setGrouping] = useState<'date' | 'trip'>('date');
  const [kind, setKind] = useState<FileKind>('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(1);
  const files = useQuery({
    queryKey: ['my-files', userId, page],
    queryFn: () => api.auth.listFiles({ page, limit }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const previousPage = () => setPage(page - 1);
  const actions = useFileActions(userId, page, previousPage);
  const { pending, error, clearError } = actions;
  useBack(pending?.action === 'confirm', () => void actions.perform(pending?.id ?? '', null));
  const reload = () => {
    clearError();
    void files.refetch();
  };
  return (
    <>
      <FileFilters
        query={query}
        kind={kind}
        onQuery={setQuery}
        onKind={setKind}
        locked={!!pending}
        total={files.data?.total}
        page={page}
      />
      <View className="flex-1 gap-1 px-4">
        <SegmentedChoice
          label="파일 묶음"
          value={grouping}
          options={[
            { value: 'date', label: '날짜별' },
            { value: 'trip', label: '여행별' },
          ]}
          onChange={(next) => {
            if (!pending) setGrouping(next);
          }}
        />
        <ErrorBanner message={error} />
        {files.isPending ? (
          <Loading />
        ) : files.isError ? (
          <ErrorView message="파일 목록을 불러오지 못했습니다." onRetry={reload} />
        ) : (
          <FileResults
            grouping={grouping}
            data={files.data}
            page={page}
            actions={actions}
            kind={kind}
            query={query}
            refreshing={files.isRefetching}
            reload={reload}
            change={(next) => {
              clearError();
              setPage(next);
            }}
          />
        )}
      </View>
      <ExtendedFab
        icon={Plus}
        label="파일 추가"
        disabled={!!pending}
        onPress={() => setAdding(true)}
      />
      {adding && <TripFilePicker userId={userId} close={() => setAdding(false)} />}
    </>
  );
}

function FileResults({
  grouping,
  data,
  page,
  actions,
  kind,
  query,
  refreshing,
  reload,
  change,
}: {
  grouping: 'date' | 'trip';
  data: AttachmentLibraryPage;
  page: number;
  actions: ReturnType<typeof useFileActions>;
  kind: FileKind;
  query: string;
  refreshing: boolean;
  reload: () => void;
  change: (page: number) => void;
}) {
  const { pending, perform } = actions;
  const disabled = !!pending || refreshing;
  const { visible, dates } = filterFiles(data.items, kind, query);
  const byTrip = grouping === 'trip';
  if (byTrip)
    visible.sort(
      (a, b) =>
        (a.trip_title ?? '').localeCompare(b.trip_title ?? '', 'ko') ||
        (a.trip_id ?? '').localeCompare(b.trip_id ?? ''),
    );
  function renderFile({ item, index }: { item: AttachmentLibraryItem; index: number }) {
    const previous = visible[index - 1];
    const heading = byTrip
      ? !previous || item.trip_id !== previous.trip_id || item.trip_title !== previous.trip_title
        ? (item.trip_title ?? '여행 미지정')
        : null
      : dates[index] !== dates[index - 1]
        ? dates[index]
        : null;
    const action = pending?.id === item.attachment_id ? pending.action : undefined;
    return (
      <>
        {heading && <Subheading className="mt-3 mb-2">{heading}</Subheading>}
        <FileLibraryRow
          item={item}
          action={action}
          disabled={disabled && action !== 'confirm'}
          onAction={(next) => void perform(item.attachment_id, next)}
        />
      </>
    );
  }

  return (
    <FlatList
      data={visible}
      keyExtractor={(item) => item.attachment_id}
      refreshing={refreshing}
      onRefresh={pending ? undefined : reload}
      contentContainerStyle={LIST_CONTENT}
      ListEmptyComponent={
        data.items.length ? (
          <EmptyState title="이 페이지에 일치하는 파일이 없습니다" />
        ) : page === 1 ? (
          <EmptyFiles />
        ) : (
          <EmptyState title="이 페이지에 파일이 없습니다" />
        )
      }
      renderItem={renderFile}
      ListFooterComponent={
        <FilePagination page={page} total={data.total} disabled={disabled} change={change} />
      }
    />
  );
}

function FilePagination({
  page,
  total,
  disabled,
  change,
}: {
  page: number;
  total: number;
  disabled: boolean;
  change: (page: number) => void;
}) {
  return (
    <View className="flex-row justify-between py-3">
      {page > 1 ? (
        <Button
          label="이전"
          variant="secondary"
          disabled={disabled}
          onPress={() => {
            change(page - 1);
          }}
        />
      ) : null}
      {page * limit < total ? (
        <Button
          label="다음"
          variant="secondary"
          disabled={disabled}
          onPress={() => {
            change(page + 1);
          }}
        />
      ) : null}
    </View>
  );
}

function LibraryHeading({ total, page }: { total: number | undefined; page: number }) {
  return (
    <>
      {total !== undefined && total > limit && (
        <Muted>검색과 필터, 여행별 묶음은 현재 페이지에 적용됩니다.</Muted>
      )}
      <Muted className="mb-2">
        {total !== undefined
          ? `${total.toLocaleString('ko-KR')}개${page > 1 ? ' · ' + page + '페이지' : ''} · `
          : ''}
        삭제한 여행·장소·첨부도 보존 중에는 저장 용량에 포함됩니다.
      </Muted>
    </>
  );
}

function EmptyFiles() {
  const router = useRouter();
  return (
    <EmptyState
      icon={Files}
      title="업로드한 파일이 없습니다"
      description="여행 상세에서 올린 사진과 영수증이 여기에 모입니다."
      action={
        <Button label="여행으로 가기" variant="secondary" onPress={() => router.push('/trips')} />
      }
    />
  );
}

/** 올리는 중인지를 여행마다 따로 적어 둔다. */
function TripUpload({
  trip,
  uploads,
}: {
  trip: { trip_id: string; title: string };
  uploads: RefObject<Map<string, DraftRef>>;
}) {
  const uploadRef = useRef({ dirty: false, busy: false });
  useEffect(() => {
    const all = uploads.current;
    all.set(trip.trip_id, uploadRef);
    return () => {
      all.delete(trip.trip_id);
    };
  }, [trip.trip_id, uploads]);
  return <TripAttachments title={trip.title} tripId={trip.trip_id} uploadRef={uploadRef} />;
}

function TripFilePicker({ userId, close }: { userId: string; close: () => void }) {
  const trips = useInfiniteQuery({
    queryKey: ['file-upload-trips', userId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({ scope: 'owned', bucket: 'all', limit: 50, cursor: pageParam }),
    getNextPageParam: (page, _pages, cursor) =>
      page.has_more && page.cursor !== cursor ? page.cursor : undefined,
    gcTime: 0,
  });
  const items = trips.data?.pages.flatMap((page) => page.items) ?? [];
  const uploads = useRef(new Map<string, DraftRef>());
  const guard = useDiscard(() => {
    const drafts = [...uploads.current.values()].map((ref) => ref.current);
    return {
      dirty: drafts.some((draft) => draft.dirty),
      busy: drafts.some((draft) => draft.busy),
      ask: askStopUpload,
    };
  });
  const dismiss = () => guard(close);
  return (
    <Modal visible onRequestClose={dismiss}>
      <Screen>
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <Heading>내 여행 선택</Heading>
            <Button label="닫기" variant="ghost" onPress={dismiss} />
          </View>
          <Muted>
            파일을 추가할 여행을 펼쳐 주세요. 동행 중인 여행은 여행 상세에서 추가할 수 있어요.
          </Muted>
          {trips.isPending && <Loading />}
          {trips.isError && (
            <ErrorView message="여행을 불러오지 못했습니다." onRetry={() => void trips.refetch()} />
          )}
          {trips.isSuccess && !items.length && <EmptyState title="내가 만든 여행이 없습니다" />}
          {items.map((trip) => (
            <TripUpload key={trip.trip_id} trip={trip} uploads={uploads} />
          ))}
          {trips.hasNextPage && (
            <Button
              variant="secondary"
              label="더보기"
              loading={trips.isFetchingNextPage}
              onPress={() => void trips.fetchNextPage()}
            />
          )}
        </View>
      </Screen>
    </Modal>
  );
}
