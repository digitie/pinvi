'use client';

export function FuelStationFrame({ src, name }: { src: string; name: string }) {
  const sandbox =
    typeof window !== 'undefined' && new URL(src).origin !== window.location.origin
      ? 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'
      : '';
  return (
    <div className="space-y-2">
      <iframe
        title={name + ' Fuel 상세'}
        src={src}
        referrerPolicy="no-referrer"
        sandbox={sandbox}
        allow="clipboard-write; web-share"
        className="h-[62dvh] w-full rounded-lg border border-hairline"
      />
      <a
        className="focus-ring inline-flex min-h-11 items-center text-sm font-semibold underline"
        href={src}
        target="_blank"
        rel="noreferrer"
      >
        Fuel에서 열기
      </a>
    </div>
  );
}
