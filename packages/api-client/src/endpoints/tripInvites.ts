import { z } from 'zod';
import type { ApiClient } from '../client';

const roleSchema = z.enum(['viewer', 'editor']);
const modeSchema = z.enum(['single', 'group']);
const statusSchema = z.enum([
  'available',
  'pending',
  'joined',
  'owner',
  'declined',
  'wrong_account',
  'full',
  'unavailable',
]);

const inviteInputSchema = z
  .object({
    role: roleSchema,
    mode: modeSchema,
    max_uses: z.number().int().min(1).max(50),
    expires_in_days: z.number().int().min(1).max(30),
    email: z.email().optional(),
  })
  .refine(
    (item) => (item.mode === 'group' ? item.max_uses >= 2 && !item.email : item.max_uses === 1),
    { message: '개인 초대는 한 명, 단체 초대는 이메일 지정 없이 두 명 이상이어야 합니다.' },
  );

const inviteSchema = z.object({
  invite_id: z.string(),
  role: roleSchema,
  mode: modeSchema,
  max_uses: z.number().int(),
  used_count: z.number().int(),
  expires_at: z.string(),
  revoked_at: z.string().nullable(),
  email_bound: z.boolean(),
  email: z.string().nullable(),
});
const requestSchema = z.object({
  request_id: z.string(),
  invite_id: z.string(),
  nickname: z.string(),
  role: roleSchema,
  created_at: z.string(),
});
const previewSchema = z.object({
  trip_id: z.string(),
  title: z.string(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  role: roleSchema,
  mode: modeSchema,
  status: statusSchema,
  email_bound: z.boolean(),
  expires_at: z.string().nullable(),
});

const emailPreviewSchema = previewSchema
  .pick({
    trip_id: true,
    title: true,
    start_date: true,
    end_date: true,
  })
  .extend({
    role: z.enum(['viewer', 'editor', 'co_owner']),
    status: z.enum(['available', 'joined']),
  });
export type EmailInvitePreview = z.infer<typeof emailPreviewSchema>;
export type JoinInviteInput = z.infer<typeof inviteInputSchema>;
export type JoinInvite = z.infer<typeof inviteSchema>;
export type JoinRequest = z.infer<typeof requestSchema>;
export type JoinPreview = z.infer<typeof previewSchema>;
export type InviteRole = z.infer<typeof roleSchema>;
export type InviteStatus = z.infer<typeof statusSchema>;

const tripPath = (tripId: string) => '/trips/' + encodeURIComponent(tripId);

// 초대 원문은 요청 본문에만 넣어 조회 주소와 캐시 키에 남기지 않는다.
const joinPost = (token: string, expectedUserId?: string): RequestInit => ({
  method: 'POST',
  cache: 'no-store',
  body: JSON.stringify({ token, expected_user_id: expectedUserId }),
});

export const tripInvites = (client: ApiClient) => ({
  createJoinInvite: (tripId: string, input: JoinInviteInput) =>
    client.request(tripPath(tripId) + '/join-invites', {
      method: 'POST',
      body: JSON.stringify(inviteInputSchema.parse(input)),
      schema: inviteSchema.extend({ url: z.string() }),
    }),
  listJoinInvites: (tripId: string) =>
    client.request(tripPath(tripId) + '/join-invites', {
      method: 'GET',
      cache: 'no-store',
      schema: z.object({ invites: z.array(inviteSchema), requests: z.array(requestSchema) }),
    }),
  revokeJoinInvite: (tripId: string, inviteId: string) =>
    client.requestNoContent(tripPath(tripId) + '/join-invites/' + encodeURIComponent(inviteId), {
      method: 'DELETE',
    }),
  decideJoinRequest: (tripId: string, requestId: string, decision: 'approve' | 'decline') =>
    client.requestNoContent(tripPath(tripId) + '/join-requests/' + encodeURIComponent(requestId), {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),
  previewJoin: (tripId: string, token: string) =>
    client.request(tripPath(tripId) + '/join-preview', {
      ...joinPost(token),
      schema: previewSchema,
    }),
  acceptJoin: (tripId: string, token: string, expectedUserId: string) =>
    client.request(tripPath(tripId) + '/join', {
      ...joinPost(token, expectedUserId),
      schema: previewSchema,
    }),
  declineJoin: (tripId: string, token: string, expectedUserId: string) =>
    client.requestNoContent(tripPath(tripId) + '/join-decline', joinPost(token, expectedUserId)),
  previewEmailInvite: (tripId: string, companionId: string) =>
    client.request(tripPath(tripId) + '/members/' + encodeURIComponent(companionId) + '/preview', {
      method: 'GET',
      cache: 'no-store',
      schema: emailPreviewSchema,
    }),
  reissueEmailInvite: (tripId: string, companionId: string) =>
    client.requestNoContent(
      tripPath(tripId) + '/members/' + encodeURIComponent(companionId) + '/reissue',
      { method: 'POST' },
    ),
  acceptEmailInvite: (tripId: string, companionId: string) =>
    client.requestNoContent(
      tripPath(tripId) + '/members/' + encodeURIComponent(companionId) + '/accept',
      { method: 'POST' },
    ),
  leaveTrip: (tripId: string) =>
    client.requestNoContent(tripPath(tripId) + '/members/me', { method: 'DELETE' }),
  updateMemberRole: (tripId: string, companionId: string, role: InviteRole) =>
    client.requestNoContent(tripPath(tripId) + '/members/' + encodeURIComponent(companionId), {
      method: 'PATCH',
      body: JSON.stringify({ role: roleSchema.parse(role) }),
    }),
});
