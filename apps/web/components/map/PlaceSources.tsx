'use client';
import { facility, placeFacts, useParking, type Place } from '@/lib/mobility';

export function PlaceSources({
  card,
  preview = false,
  category,
}: {
  card: Place;
  preview?: boolean;
  category?: string | null;
}) {
  const parking = useParking(card);
  const facts = placeFacts(card, parking);
  const label = facility(card);
  const source = card.enckc;
  return (
    <>
      {label && label !== category && <p className="font-semibold text-ink">{label}</p>}
      {facts.length > 0 && (
        <div className="space-y-1 text-sm text-body">
          {facts.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      {!preview && source?.headword.trim() && (
        <section className="my-2 border-l-2 border-hairline pl-3 text-sm">
          <h3 className="font-semibold text-ink">
            {source.headword}
            {source.field && ' · ' + source.field}
          </h3>
          {source.description && <p>{source.description}</p>}
          {source.keywords.length > 0 && (
            <p className="text-xs text-muted">{[...new Set(source.keywords)].join(' · ')}</p>
          )}
          {source.media_title && (
            <p className="text-xs text-muted">관련 자료 · {source.media_title}</p>
          )}
          <a
            href={source.url}
            className="focus-ring inline-flex min-h-11 items-center underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            한국민족문화대백과사전 원문
          </a>
        </section>
      )}
    </>
  );
}
