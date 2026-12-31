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
import { useDiscardPage } from '../lib/useBack';
import { PolicyLink } from './PolicyLink';
import {
  Body,
  Button,
  Card,
  Checkbox,
  ErrorBanner,
  Field,
  type FieldHandle,
  Heading,
  Muted,
  Subheading,
} from './ui';

export function AccountCompletion({
  user,
  standalone = false,
}: {
  user: AuthUser;
  standalone?: boolean;
}) {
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
  useDiscardPage({
    dirty:
      submitted === null &&
      (nickname !== (user.nickname ?? '') || Object.values(checked).some(Boolean)),
    busy,
  });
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
  const Container = standalone ? View : Card;
  return (
    <Container className="gap-3">
      {standalone ? (
        <Heading className="mb-2 text-pv-title">프로필 완성하기</Heading>
      ) : (
        <Subheading>추가 프로필 완성</Subheading>
      )}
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
            label={standalone ? '닉네임 (필수)' : '닉네임'}
            value={nickname}
            error={nicknameError}
            onChangeText={(text) => {
              setNickname(text);
              setNicknameError(undefined);
            }}
            maxLength={80}
            editable={!busy}
          />
          {standalone ? (
            <Body className="mt-4 font-pinvi-semibold">필수 동의</Body>
          ) : (
            <Muted>저장하면 아래에서 동의한 항목도 함께 기록됩니다.</Muted>
          )}
          <View className="gap-pv-seam overflow-hidden rounded-pv-group">
            {profileRequiredConsents.map((item) => (
              <View
                key={item.type}
                className="flex-row items-center gap-2 bg-surface-strong px-3 py-2"
              >
                <View className="flex-1">
                  <Checkbox
                    checked={!!checked[item.type]}
                    label={(standalone ? '(필수) ' : '[필수] ') + item.label}
                    onToggle={(v) => {
                      if (!busy) setChecked((prev) => ({ ...prev, [item.type]: v }));
                    }}
                  />
                </View>
                <PolicyLink inline="전문 보기" slug={item.slug} label={item.label + ' 전문 보기'} />
              </View>
            ))}
          </View>
          {standalone && <Body>선택 동의</Body>}
          {profileOptionalConsents.map((item) => (
            <Checkbox
              key={item.type}
              checked={!!checked[item.type]}
              label={(standalone ? '(선택) ' : '[선택] ') + item.label}
              onToggle={(v) => {
                if (!busy) setChecked((prev) => ({ ...prev, [item.type]: v }));
              }}
            />
          ))}
          <ErrorBanner message={error} />
          <Button
            label={standalone ? '완료' : '프로필 저장'}
            onPress={submit}
            loading={busy}
            disabled={!required}
          />
        </>
      )}
    </Container>
  );
}
