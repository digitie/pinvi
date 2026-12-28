'use client';

import { publicErrorText, publicFixedErrorText } from '@/lib/errorText';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { joinAuthHref, parseJoinReturn } from '@/lib/joinReturn';
import { safeLoginReturnTo } from '@/lib/loginReturnTo';
import { ApiClient, ApiError, authApi } from '@pinvi/api-client';
import { validateForm, type FieldErrors } from '@pinvi/domain';
import { LoginRequestSchema } from '@pinvi/schemas';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const apiClient = new ApiClient({
  baseUrl: process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801',
});

type OAuthProviderName = 'google' | 'naver' | 'kakao';

const DISABLED_OAUTH_PROVIDERS: Record<OAuthProviderName, boolean> = {
  google: false,
  naver: false,
  kakao: false,
};

const OAUTH_PROVIDER_LABELS: Record<OAuthProviderName, string> = {
  google: 'Google',
  naver: 'Naver',
  kakao: 'Kakao',
};

function parseOAuthProvider(provider: string | null): OAuthProviderName {
  if (provider === 'naver' || provider === 'kakao') {
    return provider;
  }
  return 'google';
}

function getOAuthErrorMessage(code: string, provider: OAuthProviderName = 'google') {
  const label = OAUTH_PROVIDER_LABELS[provider];
  const messages: Record<string, string> = {
    OAUTH_ACCOUNT_LINK_REQUIRED: `이미 같은 이메일의 Pinvi 계정이 있습니다. 이메일로 로그인한 뒤 프로필에서 ${label}을 연결해 주세요.`,
    OAUTH_CALLBACK_INVALID: `${label} 로그인 응답이 올바르지 않습니다. 다시 시도해 주세요.`,
    OAUTH_EMAIL_UNVERIFIED: `${label} 계정의 이메일 인증을 확인할 수 없습니다. 인증 메일 또는 provider 이메일 설정을 확인해 주세요.`,
    OAUTH_PROVIDER_DENIED: `${label} 로그인이 취소되었습니다.`,
    OAUTH_PROVIDER_ERROR: `${label} 계정 확인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.`,
    OAUTH_STATE_INVALID: `${label} 로그인 요청이 만료되었습니다. 다시 시작해 주세요.`,
  };
  return messages[code] ?? `${label} 로그인을 완료하지 못했습니다.`;
}

// URL의 `?error=` 쿼리로 전달되는 OAuth 콜백 오류 — 마운트 시 1회만 읽으면 되는 순수 파생값이므로
// effect 대신 초기 state 계산에서 바로 읽는다(react-hooks/set-state-in-effect).
function readOAuthErrorFromLocation(search: string): string | null {
  const params = new URLSearchParams(search);
  const code = params.get('error');
  if (!code) {
    return null;
  }
  return getOAuthErrorMessage(code, parseOAuthProvider(params.get('provider')));
}

const noopSubscribe = () => () => {};

/**
 * 하이드레이션 전에는 false — 서버 HTML의 제출 버튼을 비활성으로 둔다. 하이드레이션 전 클릭은 React
 * 핸들러 없이 폼을 네이티브로 /login에 제출해 입력만 지웠다(2026-11-02 prod e2e).
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/**
 * "로그인 유지" — 라벨 전체가 클릭 영역(44px 행), 설명은 `aria-describedby`. 하이드레이션 전에는 비활성 —
 * 그 전 클릭은 DOM만 바꾸고 React state(제출 본문)에는 남지 않는다(제출 버튼과 같은 이유).
 */
function RememberMeField({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        id="login-remember-me"
        type="checkbox"
        className="checkbox mt-3"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby="login-remember-me-hint"
        data-testid="login-remember-me"
      />
      <div className="flex-1">
        <label
          htmlFor="login-remember-me"
          className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink"
        >
          로그인 유지
        </label>
        <p id="login-remember-me-hint" className="text-sm text-muted">
          켜면 이 기기에서 1년 동안 로그인 상태를 유지합니다. 끄면 마지막 사용 후 7일까지
          유지됩니다. 공용 기기에서는 사용 후 로그아웃하세요.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const hydrated = useHydrated();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberGoogle, setRememberGoogle] = useState(true);
  const [rememberMe, setRememberMe] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [oauthProviders, setOauthProviders] = useState(DISABLED_OAUTH_PROVIDERS);
  const [oauthLoading, setOauthLoading] = useState<OAuthProviderName | null>(null);
  const [oauthProvidersLoading, setOauthProvidersLoading] = useState(true);
  const locationSearch = useSyncExternalStore(
    noopSubscribe,
    () => window.location.search,
    () => '',
  );
  const [oauthErrorOverride, setOauthError] = useState<string | null | undefined>(undefined);
  const oauthError =
    oauthErrorOverride === undefined
      ? readOAuthErrorFromLocation(locationSearch)
      : oauthErrorOverride;
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadProviders = async () => {
      try {
        const result = await authApi(apiClient).oauthProviders();
        if (!active) {
          return;
        }
        const next = { ...DISABLED_OAUTH_PROVIDERS };
        for (const provider of result.providers) {
          if (provider.provider in next) {
            next[provider.provider] = provider.enabled;
          }
        }
        setOauthProviders(next);
      } catch (err) {
        if (active) {
          setOauthError(
            (current) =>
              current ??
              readOAuthErrorFromLocation(window.location.search) ??
              publicFixedErrorText(err, '소셜 로그인 상태를 불러오지 못했습니다.'),
          );
        }
      } finally {
        if (active) {
          setOauthProvidersLoading(false);
        }
      }
    };

    void loadProviders();

    return () => {
      active = false;
    };
  }, []);

  const focusField = (field: string | null) => {
    if (field === 'email') emailRef.current?.focus();
    else if (field === 'password') passwordRef.current?.focus();
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    setResendNotice(null);

    const result = validateForm(LoginRequestSchema, { email, password });
    setFieldErrors(result.fieldErrors);
    if (!result.success || !result.data) {
      focusField(result.firstField);
      return;
    }

    setLoading(true);
    try {
      await authApi(apiClient).login({ ...result.data, remember_me: rememberMe });
      router.push(safeLoginReturnTo(new URLSearchParams(window.location.search).get('next')));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_NOT_VERIFIED') {
          const dispatched = err.details?.verification_email_dispatched === true;
          setUnverifiedEmail(result.data.email);
          setError(
            dispatched
              ? '이메일 인증이 필요합니다. 인증 메일을 다시 보냈어요. 메일함(스팸함)을 확인해 주세요.'
              : '이메일 인증이 필요합니다. 메일함을 확인하시고, 받지 못했다면 아래에서 다시 보낼 수 있어요.',
          );
        } else if (err.code === 'AUTH_INVALID_CREDENTIALS') {
          setError('이메일 또는 비밀번호가 올바르지 않습니다.');
        } else {
          setError(publicErrorText(err, err.message));
        }
      } else {
        setError('알 수 없는 오류가 발생했습니다.');
      }
    } finally {
      setLoading(false);
    }
  };

  const onResend = async () => {
    if (!unverifiedEmail) return;
    setResendLoading(true);
    setResendNotice(null);
    try {
      await authApi(apiClient).resendVerification({ email: unverifiedEmail });
      setResendNotice('인증 메일을 보냈어요. 메일함(스팸함)을 확인해 주세요.');
    } catch (err) {
      setResendNotice(
        publicFixedErrorText(err, '재발송에 실패했어요. 잠시 후 다시 시도해 주세요.'),
      );
    } finally {
      setResendLoading(false);
    }
  };

  const onOAuthStart = async (provider: OAuthProviderName) => {
    setOauthError(null);
    setOauthLoading(provider);
    const label = OAUTH_PROVIDER_LABELS[provider];
    try {
      const result = await authApi(apiClient).startOAuth(provider, {
        return_to: safeLoginReturnTo(new URLSearchParams(window.location.search).get('next')),
        mode: 'login',
        remember_me: provider === 'google' ? rememberGoogle : rememberMe,
      });
      window.location.assign(result.authorize_url);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OAUTH_NOT_CONFIGURED') {
        setOauthError(`${label} 로그인이 아직 설정되지 않았습니다.`);
      } else if (err instanceof ApiError) {
        setOauthError(publicErrorText(err, err.message));
      } else {
        setOauthError(`${label} 로그인을 시작하지 못했습니다.`);
      }
    } finally {
      setOauthLoading(null);
    }
  };

  const oauthDisabled = (provider: OAuthProviderName) =>
    oauthProvidersLoading || !oauthProviders[provider] || oauthLoading !== null;
  // 로딩 중에는 skeleton만, 완료 후에는 활성 provider만 — 도착 뒤 버튼이 사라지는 layout shift 방지.
  const visibleOAuthProviders = (['google', 'naver', 'kakao'] as const).filter(
    (provider) => !oauthProvidersLoading && oauthProviders[provider],
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-ink">로그인</h1>
        <p className="text-sm text-muted">이메일과 비밀번호로 로그인하세요.</p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" data-testid="login-form" noValidate>
        <FormField
          ref={emailRef}
          id="login-email"
          label="이메일"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
          data-testid="login-email"
        />

        <FormField
          ref={passwordRef}
          id="login-password"
          label="비밀번호"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          data-testid="login-password"
        />

        {/* 소셜 로그인 버튼(폼 밖)도 같은 선택을 따른다. */}
        <RememberMeField checked={rememberMe} onChange={setRememberMe} disabled={!hydrated} />

        {error && (
          <p className="text-sm text-error-text" role="alert" data-testid="login-error">
            <ErrorText>{error}</ErrorText>
          </p>
        )}

        {unverifiedEmail && (
          <div className="space-y-2 rounded-sm bg-canvas p-3" data-testid="resend-verification">
            <Button
              variant="secondary"
              size="sm"
              onClick={onResend}
              loading={resendLoading}
              data-testid="resend-verification-button"
            >
              {resendLoading ? '인증 메일 보내는 중…' : '인증 메일 다시 보내기'}
            </Button>
            {resendNotice && (
              <p
                className="text-sm text-muted"
                role="status"
                data-testid="resend-verification-notice"
              >
                <ErrorText>{resendNotice}</ErrorText>
              </p>
            )}
          </div>
        )}

        <Button
          type="submit"
          fullWidth
          loading={loading}
          disabled={!hydrated}
          data-testid="login-submit"
        >
          {loading ? '로그인 중…' : '로그인'}
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        계정이 없으신가요?{' '}
        <Link
          href={joinAuthHref('/signup', parseJoinReturn(locationSearch))}
          className="focus-ring rounded-sm font-medium text-ink underline decoration-muted underline-offset-4 hover:decoration-ink"
        >
          회원가입
        </Link>
      </p>

      <SocialLogin
        oauthProvidersLoading={oauthProvidersLoading}
        visibleOAuthProviders={visibleOAuthProviders}
        oauthError={oauthError}
        rememberGoogle={rememberGoogle}
        hydrated={hydrated}
        oauthLoading={oauthLoading}
        setRememberGoogle={setRememberGoogle}
        oauthDisabled={oauthDisabled}
        onOAuthStart={onOAuthStart}
      />
    </div>
  );
}

function SocialLogin({
  oauthProvidersLoading,
  visibleOAuthProviders,
  oauthError,
  rememberGoogle,
  hydrated,
  oauthLoading,
  setRememberGoogle,
  oauthDisabled,
  onOAuthStart,
}: {
  oauthProvidersLoading: boolean;
  visibleOAuthProviders: OAuthProviderName[];
  oauthError?: string | null;
  rememberGoogle: boolean;
  hydrated: boolean;
  oauthLoading: OAuthProviderName | null;
  setRememberGoogle: (value: boolean) => void;
  oauthDisabled: (provider: OAuthProviderName) => boolean;
  onOAuthStart: (provider: OAuthProviderName) => Promise<void>;
}) {
  return oauthProvidersLoading || visibleOAuthProviders.length > 0 || oauthError ? (
    <>
      {/* 구분선은 실제로 아래에 소셜 버튼이 있거나 올 때만. 오류만 있으면 문장만 남긴다. */}
      {oauthProvidersLoading || visibleOAuthProviders.length > 0 ? (
        <div className="flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-hairline" />
          <span className="text-sm text-muted">또는</span>
          <span className="h-px flex-1 bg-hairline" />
        </div>
      ) : null}

      <div className="space-y-2" aria-busy={oauthProvidersLoading || undefined}>
        {oauthError && (
          <p className="text-sm text-error-text" role="alert" data-testid="oauth-error">
            <ErrorText>{oauthError}</ErrorText>
          </p>
        )}

        {oauthProvidersLoading ? (
          // 로딩 중 자리 고정 — 버튼 1개 높이(44px)만큼 skeleton, 도착 후 layout shift 없음.
          <div className="min-h-11 animate-pulse rounded-sm bg-canvas" aria-hidden="true" />
        ) : null}

        {visibleOAuthProviders.includes('google') && (
          <label className="flex min-h-12 items-center gap-3 text-sm text-ink">
            <input
              type="checkbox"
              className="checkbox"
              checked={rememberGoogle}
              disabled={!hydrated || !!oauthLoading}
              onChange={(e) => setRememberGoogle(e.target.checked)}
              aria-label="Google 로그인 유지"
            />
            <span>
              Google 로그인 유지{' '}
              <span className="text-muted">· 1년간, 공용 기기에서는 꺼 주세요</span>
            </span>
          </label>
        )}
        {visibleOAuthProviders.map((provider) => {
          const label = OAUTH_PROVIDER_LABELS[provider];
          return (
            <Button
              key={provider}
              variant="secondary"
              fullWidth
              disabled={oauthDisabled(provider)}
              loading={oauthLoading === provider}
              onClick={() => onOAuthStart(provider)}
              data-testid={`${provider}-oauth-start`}
            >
              {oauthLoading === provider ? `${label} 연결 중…` : `${label}로 계속하기`}
            </Button>
          );
        })}
      </div>
    </>
  ) : null;
}
