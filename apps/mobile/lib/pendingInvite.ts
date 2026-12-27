import { z } from 'zod';
import { validSegment, type InviteLink } from './invites';

const KEY = 'pinvi.pending_invite';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

// 브라우저에서 이메일 인증 중 앱이 종료되어도 로그인 직후 초대를 다시 검토할 수 있게 한다.
// 저장소를 사용할 수 없는 환경에서는 메모리 복귀만 유지한다.
export async function savePendingInvite(link: InviteLink | null): Promise<void> {
  try {
    const store = await import('expo-secure-store');
    if (link) await store.setItemAsync(KEY, JSON.stringify({ link, savedAt: Date.now() }));
    else await store.deleteItemAsync(KEY);
  } catch {
    // 초대 보관 실패가 로그인까지 막지 않게 한다.
  }
}

const segment = z.string().refine(validSegment);
const savedInvite = z.object({
  savedAt: z.number(),
  link: z.union([
    z.object({ tripId: segment, token: segment }),
    z.object({ tripId: segment, invite: segment }),
  ]),
});

export async function readPendingInvite(): Promise<InviteLink | null> {
  try {
    const store = await import('expo-secure-store');
    const raw = await store.getItemAsync(KEY);
    if (!raw) return null;
    const parsed = savedInvite.safeParse(JSON.parse(raw));
    if (parsed.success && Date.now() - parsed.data.savedAt < MAX_AGE) return parsed.data.link;
    await savePendingInvite(null);
    return null;
  } catch {
    return null;
  }
}
