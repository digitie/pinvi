import { defaultRemember, rememberPayload } from '@pinvi/mobile-login';
import { AccountPassword } from '../../components/AccountPassword';
import { ResendVerification } from '../../components/ResendVerification';
import { useController, useForm } from 'react-hook-form';
import { useState, type RefObject } from 'react';
import { Link2, MapPin } from 'lucide-react-native';
import { usePalette } from '../../lib/theme';
import { Pressable, View } from 'react-native';
import { Link } from 'expo-router';
import { LoginRequestSchema } from '@pinvi/schemas';
import { ApiError } from '@pinvi/api-client';
import { validateForm } from '@pinvi/domain';
import { useAuth } from '../../lib/auth';
import { OAuthCancelledError, OAuthProviderError, loginWithGoogle } from '../../lib/oauth';
import {
  Body,
  Button,
  Checkbox,
  ErrorBanner,
  Field,
  Heading,
  Muted,
  Screen,
} from '../../components/ui';

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  OAUTH_ACCOUNT_LINK_REQUIRED:
    '이미 같은 이메일의 Pinvi 계정이 있습니다. 이메일로 로그인한 뒤 프로필에서 Google을 연결해 주세요.',
  OAUTH_EMAIL_UNVERIFIED: 'Google 계정의 이메일 인증을 확인할 수 없습니다.',
  OAUTH_ACCOUNT_LINK: '계정 연결이 필요합니다.',
};

/**
 * 로그인 화면 — 웹 `apps/web/app/(auth)/login/page.tsx` 대응.
 * 공용 `LoginRequestSchema` + `validateForm`(한국어 오류) 재사용. 성공 시 인증 상태가
 * 바뀌면 `(auth)/_layout` 가드가 홈으로 리다이렉트한다.
 */
export default function LoginScreen({
  stepRef,
}: {
  /** 창 안에서 쓸 때, 그 창의 뒤로가 먼저 닫을 단계. */
  stepRef?: RefObject<(() => void) | null>;
}) {
  const { login, adoptSession } = useAuth();
  const form = useForm<{ email: string; password: string }>({
    defaultValues: { email: '', password: '' },
    resolver: (values) => {
      const result = validateForm(LoginRequestSchema, values);
      if (result.success && result.data) return { values: result.data, errors: {} };
      return {
        values: {},
        errors: Object.fromEntries(
          Object.entries(result.fieldErrors).map(([field, message]) => [
            field,
            { type: 'validate', message },
          ]),
        ),
      };
    },
  });
  const email = useController({ name: 'email', control: form.control });
  const password = useController({ name: 'password', control: form.control });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [unverified, setUnverified] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { ink } = usePalette();
  const [visible, setVisible] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => defaultRemember('pinvi-mobile'));

  const onGoogle = async () => {
    setUnverified(null);
    setError(null);
    setGoogleLoading(true);
    try {
      const result = await loginWithGoogle({ rememberMe });
      await adoptSession(result);
      // 성공 시 상태 전환 → 그룹 가드가 홈으로 이동.
    } catch (err) {
      if (err instanceof OAuthCancelledError) {
        // 사용자가 취소 — 조용히 무시.
      } else if (err instanceof OAuthProviderError) {
        setError(OAUTH_ERROR_MESSAGES[err.code] ?? 'Google 로그인을 완료하지 못했습니다.');
      } else {
        setError('Google 로그인 중 문제가 발생했습니다.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const onSubmit = form.handleSubmit(async (credentials) => {
    setUnverified(null);
    setError(null);
    setLoading(true);
    try {
      await login({ ...credentials, ...rememberPayload(rememberMe) });
      // 성공 시 상태 전환 → 그룹 가드가 홈으로 이동.
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_NOT_VERIFIED') {
          setUnverified(credentials.email);
          setError('이메일 인증이 필요합니다. 메일을 확인해 주세요.');
        } else if (err.code === 'AUTH_INVALID_CREDENTIALS') {
          setError('이메일 또는 비밀번호가 올바르지 않습니다.');
        } else {
          setError(err.message);
        }
      } else {
        setError('로그인 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setLoading(false);
    }
  });

  if (resetting)
    return (
      <Screen>
        <View className="gap-4">
          <Heading className="text-pv-title">비밀번호 재설정</Heading>
          <AccountPassword
            initialEmail={email.field.value}
            onReturn={() => setResetting(false)}
            stepRef={stepRef}
          />
        </View>
      </Screen>
    );
  return (
    <Screen>
      <View className="flex-1 pt-3 gap-5">
        <View className="gap-2">
          <View className="flex-row items-center gap-2 mb-3">
            <MapPin color={ink} size={24} />
            <Body className="font-pinvi-bold! text-lg!">Pinvi</Body>
          </View>
          <Heading className="text-pv-title">다시 오셨네요</Heading>
          <Body>Pinvi 계정으로 여행을 계획하고 기록하세요.</Body>
        </View>

        <View className="gap-2">
          <ErrorBanner message={error} />
          {unverified && unverified === email.field.value && (
            <ResendVerification key={unverified} email={unverified} />
          )}
          <Field
            label="이메일"
            value={email.field.value}
            onChangeText={email.field.onChange}
            onBlur={email.field.onBlur}
            ref={email.field.ref}
            error={email.fieldState.error?.message}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            returnKeyType="next"
            onSubmitEditing={() => form.setFocus('password')}
            placeholder="you@example.com"
          />
          <Field
            ref={password.field.ref}
            label="비밀번호"
            value={password.field.value}
            onChangeText={password.field.onChange}
            onBlur={password.field.onBlur}
            error={password.fieldState.error?.message}
            secureTextEntry={!visible}
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={() => {
              void onSubmit();
            }}
            placeholder="비밀번호"
            trailing={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={visible ? '비밀번호 숨기기' : '비밀번호 표시'}
                className="-my-1 min-h-12 min-w-12 items-center justify-center"
                onPress={() => setVisible(!visible)}
              >
                <Muted>{visible ? '숨김' : '표시'}</Muted>
              </Pressable>
            }
          />
          <View className="rounded-pv-control px-3 py-2 bg-surface-soft">
            <Checkbox
              checked={rememberMe}
              onToggle={setRememberMe}
              label="로그인 유지"
              summary="이메일과 Google 로그인에 함께 적용돼요. 켜면 1년, 끄면 마지막 사용 후 최대 7일간 유지돼요."
            />
          </View>
          <Button
            label="로그인"
            onPress={() => {
              void onSubmit();
            }}
            loading={loading}
            disabled={googleLoading}
          />

          <Button
            icon={Link2}
            label="Google로 로그인"
            variant="secondary"
            onPress={onGoogle}
            loading={googleLoading}
            disabled={loading}
          />
        </View>

        <View className="flex-row flex-wrap items-center justify-between gap-1">
          <Link
            href="/signup"
            className="min-h-12 py-4 px-2 text-sm font-semibold text-pv-accent-text"
          >
            회원가입
          </Link>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="비밀번호 재설정"
            className="min-h-12 justify-center px-2 active:opacity-60"
            disabled={loading || googleLoading}
            onPress={() => {
              form.resetField('password');
              setVisible(false);
              setError(null);
              setResetting(true);
            }}
          >
            <Body className="font-pinvi-semibold">비밀번호 재설정</Body>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}
