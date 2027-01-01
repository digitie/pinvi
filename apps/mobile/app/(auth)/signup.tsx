import { PublicScreen } from '../../components/PublicScreen';
import { PolicyLink } from '../../components/PolicyLink';
import { profileRequiredConsents } from '@pinvi/domain';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { RegisterRequestSchema } from '@pinvi/schemas';
import type { ConsentType } from '@pinvi/schemas';
import { ApiError } from '@pinvi/api-client';
import { validateForm, type FieldErrors } from '@pinvi/domain';
import { api } from '../../lib/api';
import { useDiscardPage } from '../../lib/useBack';
import {
  Body,
  Button,
  Checkbox,
  ErrorBanner,
  Field,
  type FieldHandle,
  Heading,
  Muted,
} from '../../components/ui';

/**
 * 회원가입 화면 — 웹 `apps/web/app/(auth)/signup/page.tsx` 대응.
 * 필수 약관 4종 + 선택 1종, 공용 `RegisterRequestSchema` + `validateForm` 재사용.
 * 가입 성공 시 이메일 인증 대기 안내(`verify-email`)로 이동한다.
 */
const CONSENT_VERSION = 'v1.0';

const REQUIRED_CONSENTS = profileRequiredConsents;
const consentSummaries = {
  tos: '서비스 이용 조건과 계정 운영 기준',
  privacy: '계정, 여행계획, 첨부파일 처리 기준',
  lbs_tos: '여행 지도와 위치 기반 기능 이용 조건',
  location_collection: '현재 위치 기반 검색과 여행 일정 표시',
};
const OPTIONAL_CONSENTS: { type: ConsentType; label: string; summary: string }[] = [
  {
    type: 'marketing',
    label: '마케팅·이벤트 이메일 수신',
    summary: '업데이트, 이벤트, 베타 안내 수신',
  },
];

type ConsentState = Partial<Record<ConsentType, boolean>>;

export default function SignupScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const confirmRef = useRef<FieldHandle>(null);
  const [nickname, setNickname] = useState('');
  const [consents, setConsents] = useState<ConsentState>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<FieldHandle>(null);
  const nicknameRef = useRef<FieldHandle>(null);

  const leave = useDiscardPage({
    dirty:
      !!(email || password || confirmation || nickname) || Object.values(consents).some(Boolean),
    busy: loading,
  });
  const allRequired = REQUIRED_CONSENTS.every((item) => consents[item.type]);

  const toggle = (type: ConsentType, next: boolean) =>
    setConsents((current) => ({ ...current, [type]: next }));

  const onSubmit = async () => {
    setError(null);
    if (!allRequired) {
      setError('필수 약관에 모두 동의해 주세요.');
      return;
    }

    const consentItems = [...REQUIRED_CONSENTS, ...OPTIONAL_CONSENTS]
      .filter((item) => consents[item.type])
      .map((item) => ({ consent_type: item.type, version: CONSENT_VERSION }));

    const result = validateForm(RegisterRequestSchema, {
      email,
      password,
      nickname,
      consents: consentItems,
    });
    if (confirmation !== password) {
      setFieldErrors({ ...result.fieldErrors, confirmation: '두 비밀번호가 일치하지 않아요.' });
      return;
    }
    setFieldErrors(result.fieldErrors);
    if (!result.success || !result.data) {
      return;
    }

    setLoading(true);
    try {
      const registered = await api.auth.register(result.data);
      const { email: address } = result.data;
      leave(() =>
        router.replace(
          `/verify-email?email=${encodeURIComponent(address)}&dispatched=${registered.verification_email_dispatched}`,
        ),
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.code === 'EMAIL_ALREADY_USED' ? '이미 가입된 이메일입니다.' : err.message);
      } else {
        setError('알 수 없는 오류가 발생했습니다.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicScreen plain compact>
      <View className="gap-6">
        <View className="gap-2">
          <Heading className="text-pv-title">회원가입</Heading>
          <Body>이메일 인증을 마치면 바로 여행을 만들 수 있어요.</Body>
        </View>

        <View className="gap-4">
          <ErrorBanner message={error} />
          <Field
            label="이메일"
            value={email}
            onChangeText={setEmail}
            error={fieldErrors.email}
            autoCapitalize="none"
            keyboardType="email-address"
            inputMode="email"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <View className="gap-1">
            <Field
              ref={passwordRef}
              label="비밀번호"
              value={password}
              onChangeText={setPassword}
              error={fieldErrors.password}
              secureTextEntry
              returnKeyType="next"
              autoComplete="new-password"
              onSubmitEditing={() => confirmRef.current?.focus()}
            />
            <Muted>8자 이상</Muted>
          </View>
          <Field
            ref={confirmRef}
            label="비밀번호 확인"
            secureTextEntry
            autoComplete="new-password"
            value={confirmation}
            error={fieldErrors.confirmation}
            onChangeText={(text) => {
              setConfirmation(text);
              setFieldErrors((prev) => ({ ...prev, confirmation: '' }));
            }}
            returnKeyType="next"
            onSubmitEditing={() => nicknameRef.current?.focus()}
          />
          <Field
            ref={nicknameRef}
            label="닉네임"
            value={nickname}
            onChangeText={setNickname}
            error={fieldErrors.nickname}
            returnKeyType="done"
          />
        </View>

        <View className="gap-pv-seam overflow-hidden rounded-pv-group">
          <View className="bg-primary-tint px-4 py-2">
            <Checkbox
              label="필수 항목 전체 동의"
              checked={allRequired}
              onToggle={(next) =>
                setConsents((current) => ({
                  ...current,
                  ...Object.fromEntries(REQUIRED_CONSENTS.map(({ type }) => [type, next])),
                }))
              }
            />
          </View>
          {fieldErrors.consents ? (
            <Muted className="text-error-text">{fieldErrors.consents}</Muted>
          ) : null}
          {REQUIRED_CONSENTS.map((item) => (
            <View key={item.type} className="flex-row items-center gap-2 bg-surface-soft px-4 py-2">
              <View className="flex-1">
                <Checkbox
                  checked={!!consents[item.type]}
                  onToggle={(next) => toggle(item.type, next)}
                  label={'(필수) ' + item.label}
                  summary={consentSummaries[item.type]}
                />
              </View>
              <PolicyLink inline="전문 보기" slug={item.slug} label={item.label + ' 전문 보기'} />
            </View>
          ))}
          {OPTIONAL_CONSENTS.map((item) => (
            <View key={item.type} className="bg-surface-soft px-4 py-2">
              <Checkbox
                checked={!!consents[item.type]}
                onToggle={(next) => toggle(item.type, next)}
                label={'(선택) ' + item.label}
                summary={item.summary}
              />
            </View>
          ))}
          {!allRequired && (
            <Muted className="px-4 py-2">필수 약관 4개에 동의하면 가입할 수 있어요.</Muted>
          )}
        </View>
        <Button
          label="인증 메일 받기"
          onPress={onSubmit}
          loading={loading}
          disabled={!allRequired}
        />

        <View className="flex-row items-center justify-center gap-1">
          <Body>이미 계정이 있으신가요?</Body>
          <Link
            href="/login"
            className="min-h-12 px-3 py-4 text-sm font-semibold text-pv-accent-text"
          >
            로그인
          </Link>
        </View>
      </View>
    </PublicScreen>
  );
}
