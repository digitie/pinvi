import {
  TripCompanionInviteSchema,
  type TripCompanionRole,
  type TripCompanionResponse,
  type TripResponse,
} from '@pinvi/schemas';
import { companionJoined } from './companion';

export function tripInviteError(
  email: string,
  role: TripCompanionRole,
  members: Pick<TripCompanionResponse, 'joined_at' | 'invited_email'>[],
) {
  const trimmed = email.trim();
  if (!TripCompanionInviteSchema.safeParse({ email: trimmed, role }).success)
    return '올바른 이메일을 입력하세요.';
  if (
    members.some(
      (m) => !companionJoined(m) && m.invited_email?.toLowerCase() === trimmed.toLowerCase(),
    )
  )
    return '이미 초대 대기 중입니다. 동행 관리에서 초대 이메일을 재발송하세요.';
  return null;
}

// 날짜 입력은 기기 시간대와 무관하게 한국 시간으로 그날 마지막 초까지 유효하다.
export function tripShareExpiry(date: string, now = Date.now()) {
  if (!date) return { expires_at: null, error: null };
  const midnight = Date.parse(date + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(midnight) ||
    new Date(midnight).toISOString().slice(0, 10) !== date
  )
    return { expires_at: null, error: '만료일을 YYYY-MM-DD 형식으로 입력하세요.' };
  const end = new Date(date + 'T23:59:59+09:00');
  if (end.getTime() <= now)
    return { expires_at: null, error: '만료일은 오늘 이후로 선택해 주세요.' };
  return { expires_at: end.toISOString(), error: null };
}

type SharedFields = Pick<TripResponse, 'title' | 'description' | 'region_hint'>;

export function sharedTripPatch(original: SharedFields, draft: SharedFields) {
  const patch: Partial<SharedFields> = {};
  const title = draft.title.trim();
  const description = draft.description?.trim() ? draft.description : null;
  const region = draft.region_hint?.trim() || null;
  if (title !== original.title) patch.title = title;
  if (description !== original.description) patch.description = description;
  if (region !== original.region_hint) patch.region_hint = region;
  return patch;
}
