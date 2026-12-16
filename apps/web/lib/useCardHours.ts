import { cardHours } from '@pinvi/domain';
import { useSnapshotMinute } from '@pinvi/hooks';
import type { FeatureDetailCard } from '@pinvi/schemas';

export function useCardHours(card: FeatureDetailCard | null | undefined) {
  const fresh = useSnapshotMinute(
    card?.kind === 'place' ? card.hours_summary?.as_of_ms : undefined,
  );
  return cardHours(card, fresh);
}
