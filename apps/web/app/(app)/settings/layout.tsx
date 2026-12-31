'use client';

import Link from 'next/link';
import { UpLink } from '@/components/ui/UpLink';
import { AccountMenu } from '@/components/app/AccountMenu';
import { ArrowLeft } from 'lucide-react';
import { LEGAL_DOC_LINKS, legalDocHref } from '@/lib/legalDocLinks';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/settings') return children;
  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-3 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-10">
      <aside className="hidden border-r border-hairline pr-7 lg:block">
        <AccountMenu path={pathname} />
      </aside>
      <div className="min-w-0 space-y-5">
        <UpLink
          href="/settings"
          className="focus-ring inline-flex min-h-12 items-center gap-2 text-sm font-semibold lg:hidden"
        >
          <ArrowLeft className="size-5" aria-hidden />내 정보
        </UpLink>
        {children}
        <SettingsLegalLinks />
      </div>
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
              className="focus-ring inline-flex min-h-12 items-center rounded-sm text-ink underline decoration-hairline underline-offset-4 hover:decoration-ink"
            >
              {doc.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
