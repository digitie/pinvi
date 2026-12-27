import { PublicColophon, PublicMasthead } from '@/components/app/PublicChrome';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: '동행 초대',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function JoinLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicMasthead />
      <main id="main" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <PublicColophon />
    </div>
  );
}
