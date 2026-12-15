import type { CardHours } from '@pinvi/domain';

/** 지도 상세와 여행 장소 패널이 같은 출처·예외일을 보인다. */
export function PlaceHours({
  hours,
  showHeadline = false,
}: {
  hours: CardHours;
  showHeadline?: boolean;
}) {
  return (
    <span className="block space-y-2 text-sm text-body [overflow-wrap:anywhere]">
      {showHeadline && hours.headline && (
        <span className="block font-semibold text-ink">{hours.headline}</span>
      )}
      {hours.groups.map(({ label, lines }) => (
        <span key={label} className="block">
          <span className="block text-xs font-semibold text-muted">{label}</span>
          <span className="block whitespace-pre-wrap tabular-nums">{lines.join('\n')}</span>
        </span>
      ))}
      <span className="block text-xs text-muted">{hours.source}</span>
    </span>
  );
}
