import { z } from 'zod';
import { safeLoginReturnTo } from '@/lib/loginReturnTo';

export type JoinSource = { kind: 'link' | 'email'; value: string };

const inviteId = z.uuid();
const singleValue = z.tuple([z.string()]);

// 초대가 두 개 이상이거나 식별자가 잘못된 경우는 일반 여행 상세로 넘기지 않는다.
export function parseEmailInvite(values: string[]): JoinSource | undefined {
  if (!values.length) return undefined;
  const id = values.length === 1 ? inviteId.safeParse(values[0]).data : undefined;
  return { kind: 'email', value: id ?? '' };
}

export function joinNext(value: string | null): string {
  const path = safeLoginReturnTo(value);
  const id = path.match(/^\/join\/([^/]+)$/)?.[1];
  return inviteId.safeParse(id).success ? path : '';
}

export function parseJoinReturn(search: string): string {
  const params = new URLSearchParams(search);
  const result = singleValue.safeParse(params.getAll('next'));
  return result.success ? joinNext(result.data[0]) : '';
}

export function joinAuthHref(path: '/login' | '/signup', value: string | null): string {
  const next = joinNext(value);
  return next ? path + '?next=' + encodeURIComponent(next) : path;
}

// 같은 탭에서만 복귀한다. 읽기 전용 공유 링크와 초대는 서로 덮어쓰지 않는다.
const key = (tripId: string) => 'pinvi.join.' + tripId;

export function saveJoin(tripId: string, source: JoinSource): boolean {
  try {
    sessionStorage.setItem(key(tripId), JSON.stringify(source));
    return true;
  } catch {
    return false;
  }
}

export function readJoin(tripId: string): JoinSource | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(key(tripId)) ?? 'null');
    if (data?.kind === 'link' && typeof data.value === 'string' && data.value) return data;
    if (data?.kind === 'email') return parseEmailInvite([data.value]) ?? null;
  } catch {
    // 저장소를 못 쓰는 탭에서는 원래 초대 링크를 다시 열도록 안내한다.
  }
  return null;
}

export function clearJoin(tripId: string, source: JoinSource) {
  const saved = readJoin(tripId);
  if (saved?.kind === source.kind && saved.value === source.value) {
    try {
      sessionStorage.removeItem(key(tripId));
    } catch {
      // 저장소 차단으로 참여 결과가 달라지지 않는다.
    }
  }
}

// 인증 메일 자체에는 복귀 주소를 추가하지 않는다. 가입했던 계정에만 연결한다.
const signupKey = (userId: string) => 'pinvi.joinSignup.' + userId;
export function rememberSignupJoin(userId: string, next: string) {
  try {
    const path = joinNext(next);
    if (path) sessionStorage.setItem(signupKey(userId), path);
  } catch {
    // 인증 대기 화면에서도 직접 돌아갈 수 있다.
  }
}

export function takeSignupJoin(userId: string): string {
  try {
    const next = joinNext(sessionStorage.getItem(signupKey(userId)));
    sessionStorage.removeItem(signupKey(userId));
    return next;
  } catch {
    return '';
  }
}
