import { z } from 'zod';
import { Iso8601Schema } from './common';
import { ConsentTypeSchema } from './user';

const RequiredRegisterConsentTypes = new Set(['tos', 'privacy', 'lbs_tos', 'location_collection']);

const RegisterConsentItemSchema = z.object({
  consent_type: ConsentTypeSchema,
  version: z.string().min(1).max(32),
});

/** 회원가입 요청. `docs/api/auth.md` §2.1. */
export const RegisterRequestSchema = z
  .object({
    email: z.string().email().max(320),
    password: z.string().min(8).max(200),
    nickname: z.string().min(1).max(80),
    consents: z.array(RegisterConsentItemSchema).min(1),
  })
  .superRefine((value, ctx) => {
    const provided = new Set<string>();
    for (const item of value.consents) {
      if (provided.has(item.consent_type)) {
        ctx.addIssue({
          code: 'custom',
          path: ['consents'],
          message: `동의 항목 중복: ${item.consent_type}`,
        });
        return;
      }
      provided.add(item.consent_type);
    }

    for (const consentType of RequiredRegisterConsentTypes) {
      if (!provided.has(consentType)) {
        ctx.addIssue({
          code: 'custom',
          path: ['consents'],
          message: `필수 동의 누락: ${consentType}`,
        });
      }
    }
  });
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

/** 회원가입 응답. */
export const RegisterResponseSchema = z.object({
  user: z.object({
    user_id: z.string().uuid(),
    email: z.string().email(),
    status: z.enum([
      'pending_verification',
      'pending_profile',
      'active',
      'disabled',
      'pending_delete',
      'deleted',
    ]),
    email_verified_at: Iso8601Schema.nullable(),
  }),
  verification_email_dispatched: z.boolean(),
});

/** 이메일 verify 요청. */
export const VerifyEmailRequestSchema = z.object({
  token: z.string().length(43),
});

/** 인증(재인증) 메일 재발송 요청. */
export const VerifyEmailResendRequestSchema = z.object({
  email: z.string().email(),
});
export type VerifyEmailResendRequest = z.infer<typeof VerifyEmailResendRequestSchema>;

/** 인증 메일 재발송 응답. enumeration 방지를 위해 항상 accepted=true. */
export const VerifyEmailResendResponseSchema = z.object({
  accepted: z.boolean(),
});
export type VerifyEmailResendResponse = z.infer<typeof VerifyEmailResendResponseSchema>;

/**
 * 이메일이 아닌 고정 로그인 ID(`apps/api/app/schemas/auth.py` `LOGIN_ID_PATTERN`과 동기).
 * 가입은 여전히 이메일만 받으므로 이런 계정은 `pinvi-admin-bootstrap` 고정 계정 파일로만 생긴다.
 */
export const LOGIN_ID_PATTERN = /^[a-z][a-z0-9]{2,31}$/;

/** 로그인 요청. `email` 필드는 이메일 또는 고정 로그인 ID를 받는다. */
export const LoginRequestSchema = z.object({
  email: z.union([z.string().email().max(320), z.string().regex(LOGIN_ID_PATTERN)]),
  password: z.string().min(1),
  /**
   * "로그인 유지" — true면 서버가 refresh session을 로그인부터 365일 유지한다(access는 그대로 10분).
   * 운영 권한 역할(admin/operator/cpo)은 서버가 무시한다.
   */
  remember_me: z.boolean().optional(),
});

/** /auth/me 응답 user. */
export const AuthUserOAuthIdentitySchema = z.object({
  provider: z.enum(['google', 'naver', 'kakao']),
  provider_email: z.string().max(320).nullable(),
  provider_email_verified: z.boolean().nullable(),
  display_name: z.string().nullable(),
  linked_at: Iso8601Schema,
  last_login_at: Iso8601Schema.nullable(),
});

export const AuthUserSchema = z.object({
  user_id: z.string().uuid(),
  email: z.string().max(320),
  nickname: z.string().nullable(),
  avatar_url: z.string().url().nullable(),
  avatar_kind: z.enum(['default', 'upload', 'external']).default('default'),
  avatar_content_type: z.string().nullable().default(null),
  avatar_byte_size: z.number().int().nullable().default(null),
  avatar_updated_at: Iso8601Schema.nullable().default(null),
  has_avatar: z.boolean().default(false),
  status: z.enum([
    'pending_verification',
    'pending_profile',
    'active',
    'disabled',
    'pending_delete',
    'deleted',
  ]),
  roles: z.array(z.enum(['user', 'admin', 'operator', 'cpo'])),
  email_verified_at: Iso8601Schema.nullable(),
  has_password: z.boolean(),
  oauth_identities: z.array(AuthUserOAuthIdentitySchema).default([]),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

/**
 * 관리자 셸이 읽는 identity(`GET /auth/me`). 역할 값은 형식을 검사하지 않고 그대로 받는다 — 관리자 화면은 common
 * `parseAdminIdentity`/`useAdminRoles`(AC-17)가 형식 오류를 "최소 권한 + 안내"로 다루므로, 여기서 enum 배열로 검사해
 * 응답 전체를 오류로 만들면 안 된다. 역할은 이 값으로 직접 판단하지 않는다.
 */
export const AdminIdentityBodySchema = z.object({
  user_id: z.string(),
  email: z.string(),
  // client 수신용: 역할이 빠져도(서버 계약 위반) 받아서 `parseAdminIdentity`가 `missing` 형식 오류로 읽게 한다.
  roles: z.unknown().optional(),
});
export type AdminIdentityBody = z.infer<typeof AdminIdentityBodySchema>;
export type AuthUserOAuthIdentity = z.infer<typeof AuthUserOAuthIdentitySchema>;

/** OAuth provider 목록. */
export const OAuthProviderNameSchema = z.enum(['google', 'naver', 'kakao']);
export const OAuthProviderSchema = z.object({
  provider: OAuthProviderNameSchema,
  enabled: z.boolean(),
});
export const OAuthProvidersResponseSchema = z.object({
  providers: z.array(OAuthProviderSchema),
});
export type OAuthProvider = z.infer<typeof OAuthProviderSchema>;
export type OAuthProvidersResponse = z.infer<typeof OAuthProvidersResponseSchema>;

/** OAuth authorize URL 발급 요청/응답. */
export const OAuthStartRequestSchema = z.object({
  return_to: z
    .string()
    // 서버 `oauth_login_states.return_to_path` varchar(255).
    .max(255)
    .regex(/^\/(?!\/)[^\s\\]*$/)
    .default('/'),
  mode: z.enum(['login', 'link']).default('login'),
  /** "로그인 유지" — 서버가 login state에 저장해 callback이 세션 수명을 정한다. */
  remember_me: z.boolean().optional(),
});
export const OAuthStartResponseSchema = z.object({
  authorize_url: z.string().url(),
});
export type OAuthStartRequest = z.infer<typeof OAuthStartRequestSchema>;
export type OAuthStartResponse = z.infer<typeof OAuthStartResponseSchema>;

export const OAuthLinkRequestSchema = z.object({
  return_to: z
    .string()
    .regex(/^\/[\w/_\-?=&]*$/)
    .default('/profile'),
});
export type OAuthLinkRequest = z.infer<typeof OAuthLinkRequestSchema>;
