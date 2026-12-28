import type { ApiClient, authApi } from '@pinvi/api-client';
import {
  AuthUserSchema,
  ProfileCompleteRequestSchema,
  type AuthUser,
  type ConsentType,
  type OAuthProvider,
} from '@pinvi/schemas';
import { z } from 'zod';
import {
  contentTypeFromFile,
  IMAGE_UPLOAD_CONTENT_TYPES,
  isAllowedUploadContentType,
  putToPresigned,
  type UploadFileMeta,
} from './upload';

export const accountProviderLabels = {
  google: 'Google',
  kakao: '카카오',
  naver: '네이버',
} as const;
export function accountProviders(
  providers: OAuthProvider[],
  identities: AuthUser['oauth_identities'],
) {
  return Object.entries(accountProviderLabels).map(([key, label]) => {
    const provider = key as OAuthProvider['provider'];
    return {
      provider,
      label,
      enabled: providers.some((p) => p.provider === provider && p.enabled),
      identity: identities.find((i) => i.provider === provider),
    };
  });
}

export const profileRequiredConsents = [
  { type: 'tos', label: '이용약관', slug: 'terms-of-service' },
  { type: 'privacy', label: '개인정보 처리방침', slug: 'privacy-policy' },
  { type: 'lbs_tos', label: '위치기반서비스 이용약관', slug: 'lbs-terms' },
  { type: 'location_collection', label: '개인위치정보 수집·이용', slug: 'location-consent' },
] as const;
export const profileOptionalConsents = [
  { type: 'demographic_use', label: '성별·생년월 통계·추천 활용' },
  { type: 'marketing', label: '마케팅·이벤트 이메일 수신' },
] as const;

export function profileCompletion(
  nickname: string,
  checked: Partial<Record<ConsentType, boolean>>,
) {
  if (!profileRequiredConsents.every((c) => checked[c.type])) return null;
  const consents = [...profileRequiredConsents, ...profileOptionalConsents]
    .filter((c) => checked[c.type])
    .map((c) => ({ consent_type: c.type, version: 'v1.0' }));
  const result = ProfileCompleteRequestSchema.safeParse({
    nickname: nickname.trim(),
    avatar_kind: 'default',
    consents,
  });
  return result.success ? result.data : null;
}

export function accountResetToken(link: string, webOrigin: string) {
  try {
    const url = new URL(link.trim());
    if (
      url.origin !== new URL(webOrigin).origin ||
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/reset-password'
    )
      return null;
    const tokens = url.searchParams.getAll('token');
    return tokens.length === 1 && tokens[0] && /^[A-Za-z0-9_-]{43}$/.test(tokens[0])
      ? tokens[0]
      : null;
  } catch {
    return null;
  }
}

export function accountPasswordError(password: string, confirmation: string) {
  if (password.length < 8 || password.length > 200) return '비밀번호는 8~200자로 입력해 주세요.';
  return password === confirmation ? null : '새 비밀번호가 일치하지 않습니다.';
}

export function accountProfileApi(client: Pick<ApiClient, 'request'>) {
  return {
    requestPassword: (email: string) =>
      client.request('/auth/me/password/reset-request', {
        method: 'POST',
        body: JSON.stringify({ email }),
        schema: z.object({ accepted: z.literal(true) }),
      }),
    resetPassword: (expectedUserId: string, token: string, password: string) =>
      client.request('/auth/me/password/reset', {
        method: 'POST',
        body: JSON.stringify({ expected_user_id: expectedUserId, token, new_password: password }),
        schema: AuthUserSchema,
      }),
    complete: (body: z.infer<typeof ProfileCompleteRequestSchema>) =>
      client.request('/users/me/profile/complete', {
        method: 'POST',
        body: JSON.stringify(ProfileCompleteRequestSchema.parse(body)),
        schema: z.array(z.unknown()),
      }),
  };
}

export async function saveAccountAvatar(
  auth: Pick<ReturnType<typeof authApi>, 'createAvatarUploadUrl' | 'updateAvatar'>,
  file: UploadFileMeta & { body: () => Promise<Blob> },
  isCurrent: () => boolean,
) {
  const content_type = contentTypeFromFile(file);
  if (!isAllowedUploadContentType(content_type, IMAGE_UPLOAD_CONTENT_TYPES) || file.size <= 0)
    throw new Error('INVALID_IMAGE');
  if (!isCurrent()) return;
  const upload = await auth.createAvatarUploadUrl({
    filename: file.name,
    content_type,
    content_length: file.size,
  });
  if (!isCurrent()) return;
  if (file.size > upload.max_upload_bytes) throw new Error('IMAGE_TOO_LARGE');
  const body = await file.body();
  if (!isCurrent()) return;
  if (body.size !== file.size) throw new Error('INVALID_IMAGE');
  await putToPresigned(upload, body);
  if (!isCurrent()) return;
  return auth.updateAvatar({
    bucket: upload.bucket,
    storage_key: upload.storage_key,
    content_type,
    byte_size: file.size,
    public_url: upload.public_url ?? null,
  });
}
