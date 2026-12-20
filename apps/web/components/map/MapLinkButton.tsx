'use client';
import { openMapLink, type MapLink } from '@/lib/mapLinks';
import { ExternalLink } from 'lucide-react';
export function MapLinkButton({ link }: { link: MapLink }) {
  return (
    <a
      href={link.web}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        // 모바일은 앱을 먼저 시도한다(없으면 웹). PC는 기본 동작(새 탭)과 같다.
        event.preventDefault();
        openMapLink(link);
      }}
      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-sm border border-hairline px-2 text-sm font-semibold text-ink hover:bg-surface-soft"
      data-testid={`place-info-map-${link.provider}`}
    >
      {link.label}
      <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
    </a>
  );
}
