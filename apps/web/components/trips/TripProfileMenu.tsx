'use client';

import { MapStyleSelect } from '@/components/map/MapStyleControl';
import { AccountAvatar } from '@/components/app/AccountAvatar';
import { LogoutButton } from '@/components/app/LogoutButton';
import { BackPopover } from '@/components/ui/BackPopover';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import type { AuthUser } from '@pinvi/schemas';
import {
  ArrowLeft,
  CalendarDays,
  CircleUserRound,
  LayoutDashboard,
  LogOut,
  Paperclip,
  Send,
  Bell,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, type RefObject } from 'react';

const links = [
  { href: '/settings', label: '내 정보', icon: CircleUserRound },
  { href: '/settings/notifications', label: '앱 푸시 알림', icon: Bell },
  { href: '/settings/telegram', label: 'Telegram 알림', icon: Send },
  { href: '/home', label: '홈', icon: LayoutDashboard },
  { href: '/trips', label: '여행', icon: CalendarDays },
  { href: '/files', label: '파일', icon: Paperclip },
] as const;

export type TripProfile = Pick<AuthUser, 'nickname' | 'email'>;

export function TripProfileMenu({
  user,
  popover,
}: {
  user: TripProfile | null;
  popover?: { open: boolean; onOpenChange: (open: boolean) => void };
}) {
  const firstLink = useRef<HTMLAnchorElement>(null);
  const avatar = <AccountAvatar user={user} />;
  return (
    <BackPopover {...popover}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="프로필 메뉴"
          data-testid="trip-profile-trigger"
          className="focus-ring inline-flex size-[48px] shrink-0 items-center justify-center rounded-full hover:bg-surface-soft data-[state=open]:ring-2 data-[state=open]:ring-inset data-[state=open]:ring-ink"
        >
          {avatar}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="프로필 메뉴"
        align="end"
        sideOffset={12}
        collisionPadding={8}
        onOpenAutoFocus={(event) => {
          // 기본 초점 순서에서 링크를 건너뛰고 로그아웃으로 넘어가지 않게 한다.
          event.preventDefault();
          firstLink.current?.focus({ preventScroll: true });
        }}
        className="z-panel block max-h-(--radix-popover-content-available-height) w-[240px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-md border border-hairline bg-canvas px-3 py-2 text-ink shadow-overlay ring-0"
      >
        <TripProfileContent
          user={user}
          firstLink={firstLink}
          onNavigate={popover ? () => popover.onOpenChange(false) : undefined}
        />
      </PopoverContent>
    </BackPopover>
  );
}

/** 프로필 메뉴의 내용. 여행 화면의 점 세 개 메뉴도 같은 내용을 보인다(`onBack`이 있으면 되돌아가는 줄이 붙는다). */
export function TripProfileContent({
  user,
  firstLink,
  onNavigate,
  onBack,
}: {
  user: TripProfile | null;
  firstLink?: RefObject<HTMLAnchorElement | null>;
  onNavigate?: () => void;
  onBack?: () => void;
}) {
  const name = user?.nickname?.trim() || user?.email.split('@')[0] || '내 계정';
  return (
    <div role="group" aria-label="프로필 메뉴" data-testid="trip-profile-content">
      {onBack && (
        <button
          type="button"
          autoFocus
          onClick={onBack}
          className="focus-ring flex min-h-12 w-full items-center gap-2.5 rounded-sm px-2 text-left font-semibold hover:bg-surface-soft"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          여행 메뉴로
        </button>
      )}
      <div className="flex items-center gap-3 border-b border-hairline px-1.5 pb-4 pt-2">
        <AccountAvatar user={user} />
        <div className="min-w-0">
          <p className="truncate font-bold">{name}</p>
          {user && <p className="truncate text-xs text-muted">{user.email}</p>}
        </div>
      </div>
      <ul className="py-1">
        {links.map(({ href, label, icon: Icon }) => (
          <li
            key={href}
            className={href === '/home' ? 'mt-1 border-t border-hairline pt-1' : undefined}
          >
            <Link
              ref={href === '/settings' ? firstLink : undefined}
              href={href}
              onClick={onNavigate}
              className="focus-ring flex min-h-[48px] items-center gap-3 rounded-sm px-2 font-semibold hover:bg-surface-soft"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-hairline px-2 py-1">
        <MapStyleSelect />
      </div>
      <div className="relative border-t border-hairline pt-1 [&_button]:min-h-[48px] [&_button]:w-full [&_button]:border-0 [&_button]:pl-9 [&_button]:text-left [&_button:hover]:bg-surface-soft">
        <LogOut
          className="pointer-events-none absolute left-2 top-[20px] size-4"
          aria-hidden="true"
        />
        <LogoutButton />
      </div>
    </div>
  );
}
