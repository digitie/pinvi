import { useBack, useDiscardPage } from '../../../lib/useBack';
import { LegalLinks } from '../../../components/settings/LegalLinks';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError } from '@pinvi/api-client';
import {
  withdrawalPhrase,
  sameWithdrawalAccount,
  withdrawalFailure,
  type WithdrawalAccount,
} from '@pinvi/domain';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { PolicyLink } from '../../../components/PolicyLink';
import {
  Heading,
  Body,
  Button,
  ErrorBanner,
  Field,
  Muted,
  Screen,
  Subheading,
} from '../../../components/ui';

export default function WithdrawalScreen() {
  const { user, logout } = useAuth();
  return user ? <Withdrawal key={user.user_id} account={user} logout={logout} /> : null;
}

function Withdrawal({
  account,
  logout,
}: {
  account: WithdrawalAccount;
  logout: () => Promise<void>;
}) {
  const router = useRouter();
  const [phrase, setPhrase] = useState('');
  const [review, setReview] = useState<WithdrawalAccount>();
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const matches = phrase === withdrawalPhrase;
  useBack(!!review && !completed, () => {
    if (!busy) setReview(undefined);
  });
  const leave = useDiscardPage({ dirty: false, busy });

  async function proceed() {
    if (!matches || locked.current || completed) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      const current = await api.auth.me();
      if (!sameWithdrawalAccount(review ?? account, current)) {
        setReview(undefined);
        setPhrase('');
        setError('로그인 계정이 변경되었습니다. 내 정보에서 계정을 다시 확인해 주세요.');
        return;
      }
      if (!review) {
        setReview({ user_id: current.user_id, email: current.email });
        return;
      }
      try {
        await api.user.deleteMe();
      } catch (err) {
        setReview(undefined);
        setError(withdrawalFailure(err instanceof ApiError ? err.status : undefined));
        return;
      }
      setCompleted(true);
      await finish();
    } catch {
      setReview(undefined);
      setError(
        review
          ? '계정을 다시 확인하지 못해 탈퇴 신청을 중단했습니다.'
          : '탈퇴할 계정을 확인하지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function finish() {
    try {
      await logout();
      leave(() => router.replace('/login'));
    } catch {
      setError('탈퇴 신청은 접수됐지만 기기 로그아웃을 완료하지 못했습니다.');
    }
  }
  if (completed)
    return (
      <Screen hasHeader>
        <Body>회원 탈퇴 신청이 접수되었습니다.</Body>
        <ErrorBanner message={error} />
        <Button label="로그인 화면으로 이동" loading={busy} onPress={() => void finish()} />
      </Screen>
    );
  return (
    <Screen hasHeader>
      <Heading className="mb-4 text-pv-title">탈퇴를 신청할까요?</Heading>
      <View className="gap-4">
        <WithdrawalInfo />
        <View className="gap-4">
          <Subheading>본인 확인</Subheading>
          <Field
            label="탈퇴 확인 문구"
            value={phrase}
            autoCorrect={false}
            autoComplete="off"
            editable={!busy && !review}
            onChangeText={(value) => {
              setPhrase(value);
              setError(null);
            }}
          />
          <Muted>계속하려면 띄어쓰기를 포함해 ‘회원 탈퇴’를 입력해 주세요.</Muted>
          <ErrorBanner message={error} />
          {review ? (
            <>
              <Subheading>회원 탈퇴를 신청할까요?</Subheading>
              <Body>탈퇴할 계정 · {review.email}</Body>
              <Muted>
                신청하면 모든 기기에서 즉시 로그아웃되고 Telegram 알림 연결이 삭제됩니다.
              </Muted>
              <Button
                label="취소"
                variant="secondary"
                disabled={busy}
                onPress={() => setReview(undefined)}
              />
              <Button
                label="회원 탈퇴 신청 확정"
                variant="danger"
                loading={busy}
                onPress={() => void proceed()}
              />
            </>
          ) : (
            <>
              <Button
                label="탈퇴 신청 계속하기"
                variant="danger"
                disabled={!matches}
                loading={busy}
                onPress={() => void proceed()}
              />
              <Button
                label="내 정보로 돌아가기"
                variant="ghost"
                disabled={busy}
                onPress={() => router.dismissTo('/settings')}
              />
            </>
          )}
        </View>
      </View>
      <LegalLinks />
    </Screen>
  );
}

function WithdrawalInfo() {
  return (
    <View className="gap-3 rounded-pv-group bg-surface-soft p-4">
      <Subheading>탈퇴 전에 확인해 주세요</Subheading>
      <Body>
        • 신청 즉시 모든 기기에서 로그아웃되고 다시 로그인할 수 없습니다. Telegram 알림 연결도
        삭제됩니다.
      </Body>
      <Body>
        • 30일의 복구 유예 기간이 지나면 계정 정보를 삭제하거나 개인을 알아볼 수 없도록 처리합니다.
      </Body>
      <Body>
        • 유예 기간이 끝나면 내가 소유한 여행은 가입을 마친 동행에게 넘어갑니다. 동행이 없는 여행은
        휴지통으로 옮겨집니다.
      </Body>
      <PolicyLink
        inline="개인정보 보관 및 파기 기준 보기"
        slug="privacy-policy"
        label="개인정보 보관 및 파기 기준 보기"
      />
    </View>
  );
}
