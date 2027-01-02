'use client';
import { facility, placeFacts, useParking, type Place } from '@/lib/mobility';

export function PlaceSources({ card, category }: { card: Place; category?: string | null }) {
  const parking = useParking(card);
  const facts = placeFacts(card, parking);
  const label = facility(card);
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
    </>
  );
}
