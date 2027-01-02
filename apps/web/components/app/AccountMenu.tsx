'use client';
import { authApi, telegramApi } from '@pinvi/api-client';
import type { AuthUser } from '@pinvi/schemas';
import {
  CarFront,
  ChevronRight,
  KeyRound,
  Link2,
  Send,
  Bell,
  ShieldCheck,
  FileLock2,
  MessageCircleQuestionMark,
  ScrollText,
  Settings2,
  LogOut,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiClient, sharedApiClient } from '@/lib/api';
import { retryRead } from '@/lib/retryRead';
import { MapStyleSelect } from '@/components/map/MapStyleControl';
import { LogoutButton } from './LogoutButton';
import { AccountAvatar } from './AccountAvatar';

const groups: { label: string; items: [string, string, LucideIcon][] }[] = [
  {
    label: '계정 및 보안',
    items: [
      ['/profile#password', '비밀번호 변경', KeyRound],
      ['/profile#social', '소셜 계정 연결', Link2],
    ],
  },
  {
    label: '알림 및 연동',
    items: [
      ['/settings/notifications', '앱 푸시 알림', Bell],
      ['/settings/telegram', 'Telegram 알림', Send],
    ],
  },
  {
    label: '개인정보',
    items: [
      ['/settings/consents', '동의 관리', ShieldCheck],
      ['/settings/dsr', '개인정보 요청', FileLock2],
    ],
  },
  {
    label: '고객지원',
    items: [
      ['/settings/moderation', '신고 및 이의제기', MessageCircleQuestionMark],
      ['/settings/legal', '약관 및 정책', ScrollText],
    ],
  },
  { label: '', items: [['/settings/mcp-tokens', '고급 설정', Settings2]] },
];
const MY_CAR: (typeof groups)[number]['items'][number] = ['/settings/car', '내 차', CarFront];

function MenuHint({
  href,
  me,
  connected,
}: {
  href: string;
  me: AuthUser | null;
  connected: boolean | null;
}) {
  if (href === '/settings/telegram' && connected !== null)
    return (
      <span
        className={
          connected
            ? 'rounded-sm bg-success-bg px-2 py-1 text-xs font-semibold text-success-text'
            : 'text-xs text-muted'
        }
      >
        {connected ? '연결됨' : '미연결'}
      </span>
    );
  if (href.endsWith('#social') && me?.oauth_identities.length)
    return (
      <span className="max-w-[42%] truncate text-sm text-muted">
        {me.oauth_identities
          .map(
            (i) =>
              ({ google: 'Google', kakao: '카카오', naver: '네이버' })[i.provider] ?? i.provider,
          )
          .join(', ')}
      </span>
    );
  if (href.endsWith('/mcp-tokens')) return <span className="text-sm text-muted">MCP 토큰</span>;
  return null;
}
export function AccountMenu({ path }: { path: string }) {
  const [me, setMe] = useState<AuthUser | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const client = path === '/settings' ? apiClient : sharedApiClient;
    void retryRead(() => authApi(client).me(), controller.signal)
      .then((user) => {
        if (live) setMe(user);
      })
      .catch(() => {});
    if (path === '/settings')
      void telegramApi(client)
        .listTargets()
        .then((rows) => {
          if (live) setConnected(rows.some((r) => r.is_enabled && Boolean(r.last_verified_at)));
        })
        .catch(() => {});
    return () => {
      live = false;
      controller.abort();
    };
  }, [path]);
  const Tag = path === '/settings' ? 'h1' : 'h2';
  return (
    <nav aria-label="내 정보 메뉴" className="min-w-0">
      <Tag className="text-2xl font-bold tracking-tight">내 정보</Tag>
      <Link href="/profile" className="focus-ring flex items-center gap-3 rounded-sm py-4">
        <AccountAvatar large user={me} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-lg">{me?.nickname || '프로필'}</strong>
          <span className="block truncate text-sm text-muted">{me?.email || '프로필 보기'}</span>
        </span>
        <ChevronRight className="size-5 text-muted" aria-hidden />
      </Link>
      <div className="border-t border-hairline py-2">
        <MapStyleSelect />
        <p className="text-xs text-muted">
          자동은 기기의 다크 모드를 따릅니다. 이 브라우저에만 저장됩니다.
        </p>
      </div>
      {groups.map((group) => (
        <div className="border-t border-hairline py-1.5" key={group.items[0]?.[0]}>
          {group.label && (
            <h3 className="pt-1.5 text-xs font-semibold text-muted">{group.label}</h3>
          )}
          {(me?.my_car && group.label === '알림 및 연동'
            ? [...group.items, MY_CAR]
            : group.items
          ).map(([href, label, Icon]) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? 'page' : undefined}
              data-testid={'settings-tab-' + href.split('/').pop()}
              className="focus-ring -mx-2 flex min-h-12 items-center gap-3 rounded-sm px-2 text-sm font-medium hover:bg-surface-soft aria-[current=page]:bg-surface-strong aria-[current=page]:font-bold"
            >
              <Icon className="size-[18px] shrink-0" aria-hidden />
              <span className="flex-1">{label}</span>
              <MenuHint href={href} me={me} connected={connected} />
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
            </Link>
          ))}
        </div>
      ))}
      <div className="flex items-center justify-between border-t border-hairline py-1">
        <div className="flex items-center gap-2 [&_button]:border-0 [&_button]:px-0">
          <LogOut className="size-[17px]" aria-hidden />
          <LogoutButton />
        </div>
        <Link
          className="focus-ring inline-flex min-h-12 items-center text-sm text-muted"
          href="/settings/withdrawal"
        >
          회원 탈퇴
        </Link>
      </div>
    </nav>
  );
}
