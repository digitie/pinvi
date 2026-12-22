import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { BackDismissRoot } from '@kor-travel/ui/back-dismiss';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pinvi',
  description: '한국 여행 계획·기록·공유 — 지도에서 고르고, 하루씩 담고, 링크로 나눠요.',
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    title: 'Pinvi',
    capable: true,
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // 브라우저 chrome 색 = 시스템 canvas(DESIGN.md). 시스템 밖 네이비 팔레트는 폐기(Hallmark audit C9).
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <BackDismissRoot />
        {children}
      </body>
    </html>
  );
}
