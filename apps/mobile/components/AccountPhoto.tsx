import { useRef, useState } from 'react';
import { PencilLine, UserRound } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { Image, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  saveAccountAvatar,
  safeExternalUrl,
  allowedUploadMessage,
  IMAGE_UPLOAD_CONTENT_TYPES,
} from '@pinvi/domain';
import type { AuthUser } from '@pinvi/schemas';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAuthStore } from '../lib/stores';
import { useBack } from '../lib/useBack';
import { pickAccountPhoto } from '../lib/pickAccountPhoto';
import { Button, Card, ErrorBanner, Muted, Subheading } from './ui';

export function AccountPhoto({ user }: { user: AuthUser }) {
  const { ink } = usePalette();
  const { refreshUser } = useAuth();
  const avatar = useQuery({
    queryKey: ['profile-photo', user.user_id, user.avatar_updated_at],
    queryFn: () => api.auth.getAvatarDownloadUrl(),
    enabled: user.has_avatar,
    retry: false,
  });
  const uri = safeExternalUrl(
    avatar.data?.public_url ?? avatar.data?.download_url ?? user.avatar_url,
  );
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useBack(editing && !confirm, () => {
    if (!busy) setEditing(false);
  });
  useBack(confirm, () => setConfirm(false));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = () => useAuthStore.getState().authenticatedUserId === user.user_id;
  async function change(remove: boolean) {
    if (!current() || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    setConfirm(false);
    try {
      if (remove) await api.auth.deleteAvatar();
      else {
        const file = await pickAccountPhoto();
        if (!file) return;
        await saveAccountAvatar(api.auth, file, current);
      }
      if (current()) {
        await refreshUser();
        setEditing(false);
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setError(
        code === 'INVALID_IMAGE'
          ? allowedUploadMessage(IMAGE_UPLOAD_CONTENT_TYPES)
          : code === 'IMAGE_TOO_LARGE'
            ? '사진 용량을 줄여 주세요.'
            : '사진을 변경하지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <Card className="gap-3 rounded-pv-panel! rounded-br-lg! bg-primary-tint!">
      <View className="flex-row items-center gap-3">
        {user.has_avatar && uri ? (
          <Image
            source={{ uri }}
            accessibilityLabel="현재 프로필 사진"
            className="h-16 w-16 rounded-full"
          />
        ) : (
          <UserRound size={48} color={ink} />
        )}
        <View className="flex-1">
          <Subheading>프로필 사진</Subheading>
          {!user.has_avatar && <Muted>등록된 이미지 없음</Muted>}
        </View>
        {user.has_avatar && (
          <Button
            label={editing ? '닫기' : '사진 편집'}
            expanded={editing}
            icon={PencilLine}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setConfirm(false);
              setEditing(!editing);
            }}
          />
        )}
      </View>
      {avatar.isError && user.has_avatar && (
        <Button
          label="사진 다시 불러오기"
          variant="secondary"
          onPress={() => void avatar.refetch()}
        />
      )}
      <ErrorBanner message={error} />
      {(!user.has_avatar || editing) && (
        <PhotoActions
          registered={user.has_avatar}
          busy={busy}
          confirm={confirm}
          setConfirm={setConfirm}
          change={change}
        />
      )}
    </Card>
  );
}

function PhotoActions({
  registered,
  busy,
  confirm,
  setConfirm,
  change,
}: {
  registered: boolean;
  busy: boolean;
  confirm: boolean;
  setConfirm: (confirm: boolean) => void;
  change: (remove: boolean) => void;
}) {
  if (confirm)
    return (
      <>
        <Muted>프로필 사진을 삭제할까요?</Muted>
        <Button label="사진 삭제 확인" variant="danger" onPress={() => change(true)} />
        <Button label="취소" variant="secondary" onPress={() => setConfirm(false)} />
      </>
    );
  return (
    <>
      <Button
        icon={PencilLine}
        label={registered ? '사진 변경' : '사진 등록'}
        loading={busy}
        onPress={() => change(false)}
      />
      {registered && (
        <Button
          label="사진 삭제"
          variant="secondary"
          disabled={busy}
          onPress={() => setConfirm(true)}
        />
      )}
    </>
  );
}
