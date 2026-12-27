import { canEditTrip } from '@pinvi/domain';
import type { TripCompanionRole, TripView } from '@pinvi/schemas';

export const roleLabels: Record<TripCompanionRole, string> = {
  viewer: '보기·댓글',
  editor: '함께 편집',
  co_owner: '공동 소유자',
};

// 로그인 뒤 복귀 목적지는 두 초대 경로로 한정한다.
export type InviteLink = { tripId: string } & ({ token: string } | { invite: string });

export function invitePath(link: InviteLink) {
  const id = encodeURIComponent(link.tripId);
  return 'token' in link
    ? (`/join/${id}/${encodeURIComponent(link.token)}` as const)
    : (`/join-email/${id}/${encodeURIComponent(link.invite)}` as const);
}

export function validSegment(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

// 이메일 초대 대기 행은 참여한 동행이 아니다.
export function tripAccess(view: TripView, userId?: string) {
  const owner = !!userId && view.trip.owner_user_id === userId;
  const mine = userId
    ? view.companions.find((c) => c.user_id === userId && c.joined_at)
    : undefined;
  return { owner, mine, editable: (owner || !!mine) && canEditTrip(view, userId) };
}
