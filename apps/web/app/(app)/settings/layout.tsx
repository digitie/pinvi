'use client';

import Link from 'next/link';
import { LogoutButton } from '@/components/app/LogoutButton';
import { LEGAL_DOC_LINKS, legalDocHref } from '@/lib/legalDocLinks';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const TABS = [
  { href: '/settings/consents', label: '동의 관리' },
  { href: '/settings/dsr', label: '개인정보 요청' },
  { href: '/settings/moderation', label: '신고/이의제기' },
  { href: '/settings/mcp-tokens', label: 'MCP 토큰' },
  { href: '/settings/telegram', label: 'Telegram 알림' },
] as const;

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="space-y-6">
      <nav
        className="flex gap-1 overflow-x-auto border-b border-hairline pb-2 text-sm"
        aria-label="설정 메뉴"
      >
        {TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={
                active
                  ? 'min-h-11 shrink-0 rounded-sm bg-ink px-3 leading-9 font-semibold text-canvas'
                  : 'min-h-11 shrink-0 rounded-sm px-3 leading-9 font-semibold text-ink hover:bg-surface-soft'
              }
              data-testid={`settings-tab-${tab.href.split('/').pop()}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
      <SettingsLegalLinks />
      <LogoutButton />
    </div>
  );
}

/**
 * 로그인한 앱 안에서 약관·처리방침·데이터 출처 고지로 가는 길(ADR-084 리뷰 A3). 앱 셸에는 바닥글이 없어 공개
 * colophon의 법무 링크가 보이지 않는다 — 장소 기본 정보처럼 화면에 출처를 적지 않는 정보는 데이터 출처 고지가
 * 출처 표시이므로 앱 안에서도 닿아야 한다.
 */
function SettingsLegalLinks() {
  return (
    <nav
      aria-label="약관·정책"
      className="border-t border-hairline pt-4 text-sm"
      data-testid="settings-legal-links"
    >
      <p className="m-0 font-semibold text-muted">약관·정책</p>
      <ul role="list" className="m-0 mt-1 flex list-none flex-wrap gap-x-4 p-0">
        {LEGAL_DOC_LINKS.map((doc) => (
          <li key={doc.slug}>
            <Link
              href={legalDocHref(doc.slug)}
              className="focus-ring inline-flex min-h-11 items-center rounded-sm text-ink underline decoration-hairline underline-offset-4 hover:decoration-ink"
            >
              {doc.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
