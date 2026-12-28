import { useEffect, useRef, useState } from 'react';
import { FlatList, Linking, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { safeExternalUrl } from '@pinvi/domain';
import type {
  AttachmentLibraryItem,
  AttachmentLibraryPage,
  DownloadUrlResponse,
} from '@pinvi/schemas';
import { FileLibraryRow, type FileAction } from '../../components/FileLibraryRow';
import {
  Button,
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
    <Screen hasHeader scroll={false} contentClassName="px-4! pt-6!">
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

function FileLibrary({ userId }: { userId: string }) {
  const [page, setPage] = useState(1);
  const files = useQuery({
    queryKey: ['my-files', userId, page],
    queryFn: () => api.auth.listFiles({ page, limit }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const previousPage = () => setPage(page - 1);
  const { pending, perform, error, clearError } = useFileActions(userId, page, previousPage);
  const disabled = !!pending || files.isFetching;
  const reload = () => {
    clearError();
    void files.refetch();
  };
  function renderFile({ item }: { item: AttachmentLibraryItem }) {
    const action = pending?.id === item.attachment_id ? pending.action : undefined;
    return (
      <FileLibraryRow
        item={item}
        action={action}
        disabled={disabled && action !== 'confirm'}
        onAction={(next) => void perform(item.attachment_id, next)}
      />
    );
  }

  return (
    <>
      <LibraryHeading total={files.data?.total} page={page} />
      <ErrorBanner message={error} />
      {files.isPending ? (
        <Loading />
      ) : files.isError ? (
        <ErrorView message="파일 목록을 불러오지 못했습니다." onRetry={reload} />
      ) : (
        <FlatList
          data={files.data.items}
          keyExtractor={(item) => item.attachment_id}
          refreshing={files.isRefetching}
          onRefresh={pending ? undefined : reload}
          contentContainerStyle={{ paddingTop: 16 }}
          ListEmptyComponent={
            page === 1 ? <EmptyFiles /> : <EmptyState title="이 페이지에 파일이 없습니다" />
          }
          renderItem={renderFile}
          ListFooterComponent={
            <FilePagination
              page={page}
              total={files.data.total}
              disabled={disabled}
              change={(next) => {
                clearError();
                setPage(next);
              }}
            />
          }
        />
      )}
    </>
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
      {' '}
      <Heading>파일</Heading>
      {total !== undefined && (
        <Muted className="mt-2">
          {total.toLocaleString('ko-KR')}개{page > 1 ? ' · ' + page + '페이지' : ''}
        </Muted>
      )}
      <Muted>삭제한 여행·장소·첨부도 보존 중에는 저장 용량에 포함됩니다.</Muted>
    </>
  );
}

function EmptyFiles() {
  const router = useRouter();
  return (
    <EmptyState
      title="업로드한 파일이 없습니다"
      description="여행 상세에서 올린 사진과 영수증이 여기에 모입니다."
      action={
        <Button label="여행으로 가기" variant="secondary" onPress={() => router.push('/trips')} />
      }
    />
  );
}
