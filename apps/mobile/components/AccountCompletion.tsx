import { useRef, useState } from 'react';
import { View } from 'react-native';
import type { AuthUser, ConsentType } from '@pinvi/schemas';
import {
  accountProfileApi,
  profileCompletion,
  profileRequiredConsents,
  profileOptionalConsents,
} from '@pinvi/domain';
import { api, apiClient } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAuthStore } from '../lib/stores';
import { PolicyLink } from './PolicyLink';
import {
  Body,
  Button,
  Card,
  Checkbox,
  ErrorBanner,
  Field,
  type FieldHandle,
  Muted,
  Subheading,
} from './ui';

export function AccountCompletion({ user }: { user: AuthUser }) {
  const { refreshUser } = useAuth();
  const [nickname, setNickname] = useState(user.nickname ?? '');
  const [checked, setChecked] = useState<Partial<Record<ConsentType, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [nicknameError, setNicknameError] = useState<string>();
  const nicknameRef = useRef<FieldHandle>(null);
  const locked = useRef(false);
  const current = () => useAuthStore.getState().authenticatedUserId === user.user_id;
  const required = profileRequiredConsents.every((c) => checked[c.type]);
  if (user.status !== 'pending_profile') return null;

  async function checkAccount(expected: string) {
    const updated = await api.auth.me();
    if (!current() || updated.user_id !== user.user_id) return;
    const messages = [];
    if (updated.status !== 'active') messages.push('계정 활성화가 확인되지 않았습니다.');
    if (updated.nickname !== expected) messages.push('입력한 닉네임이 계정에 반영되지 않았습니다.');
    if (messages.length) {
      setError(messages.join(' '));
      return;
    }
    await refreshUser();
  }

  async function submit() {
    if (locked.current || !current()) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    let expected = submitted;
    try {
      // 웹과 같은 본문을 제출한다. 응답은 동의 목록이므로 활성화와 닉네임은 /auth/me에서 확인한다.
      if (expected === null) {
        const body = profileCompletion(nickname, checked);
        if (!body) {
          setNicknameError('닉네임을 1~80자로 입력해 주세요.');
          nicknameRef.current?.focus();
          return;
        }
        await accountProfileApi(apiClient).complete(body);
        if (!current()) return;
        expected = body.nickname;
        setSubmitted(expected);
      }
      await checkAccount(expected);
    } catch {
      setError(
        expected === null
          ? '프로필을 제출하지 못했습니다. 다시 시도해 주세요.'
          : '계정 정보를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.',
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <Card className="gap-3">
      <Subheading>추가 프로필 완성</Subheading>
      {submitted !== null ? (
        <>
          <Body>동의를 제출했습니다. 제출한 닉네임은 {submitted}입니다.</Body>
          <ErrorBanner message={error} />
          <Button label="계정 상태 다시 확인" onPress={submit} loading={busy} />
        </>
      ) : (
        <>
          <Field
            ref={nicknameRef}
            label="닉네임"
            value={nickname}
            error={nicknameError}
            onChangeText={(text) => {
              setNickname(text);
              setNicknameError(undefined);
            }}
            maxLength={80}
            editable={!busy}
          />
          <Muted>저장하면 아래에서 동의한 항목도 함께 기록됩니다.</Muted>
          {profileRequiredConsents.map((item) => (
            <View key={item.type} className="gap-1">
              <Checkbox
                checked={!!checked[item.type]}
                label={'[필수] ' + item.label}
                onToggle={(v) => {
                  if (!busy) setChecked((prev) => ({ ...prev, [item.type]: v }));
                }}
              />
              <PolicyLink slug={item.slug} label={item.label + ' 전문 보기'} />
            </View>
          ))}
          {profileOptionalConsents.map((item) => (
            <Checkbox
              key={item.type}
              checked={!!checked[item.type]}
              label={'[선택] ' + item.label}
              onToggle={(v) => {
                if (!busy) setChecked((prev) => ({ ...prev, [item.type]: v }));
              }}
            />
          ))}
          <ErrorBanner message={error} />
          <Button label="프로필 저장" onPress={submit} loading={busy} disabled={!required} />
        </>
      )}
    </Card>
  );
}
