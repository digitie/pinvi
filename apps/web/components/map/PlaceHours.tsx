import { TimeText } from '@/components/map/TimeText';
import type { CardHours } from '@pinvi/domain';

export function HoursHeadline({ hours }: { hours: CardHours }) {
  if (!hours.headline) return null;
  return (
    <span className="block">
      <span className="flex items-center gap-2 font-semibold text-ink tabular-nums">
        {hours.active && (
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
        )}
        <span className="break-keep">
          <TimeText>{hours.headline}</TimeText>
        </span>
      </span>
      <span className="mt-0.5 block text-xs whitespace-nowrap text-muted tabular-nums">
        {hours.asOf}
      </span>
    </span>
  );
}

/** 지도 상세와 여행 장소 패널이 같은 출처·예외일을 보인다. */
export function PlaceHours({
  hours,
  showHeadline = false,
}: {
  hours: CardHours;
  showHeadline?: boolean;
}) {
  return (
    <div className="space-y-3 text-sm text-body [overflow-wrap:anywhere]">
      {showHeadline && <HoursHeadline hours={hours} />}
      {hours.week.length > 0 && (
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink">주간 영업시간</span>
          <ul aria-label="주간 영업시간">
            {hours.week.map(({ day, text, today, timed }) => (
              <li
                key={day || text}
                className={`flex items-center justify-between gap-2 rounded-sm px-2 py-1 ${today ? 'bg-primary-tint-soft' : ''}`}
              >
                <span className={today ? 'shrink-0 font-semibold text-ink' : 'shrink-0 text-body'}>
                  {day}
                  {today && (
                    <span className="ml-1.5 inline-block rounded-full bg-primary-tint px-1.5 py-0.5 text-xs font-semibold text-ink">
                      오늘
                    </span>
                  )}
                </span>
                <span
                  className={
                    timed
                      ? 'text-right font-semibold text-ink tabular-nums'
                      : 'text-right text-muted'
                  }
                >
                  <TimeText>{text}</TimeText>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {hours.groups.map(({ label, lines }) => (
        <span key={label} className="block border-t border-hairline pt-2.5">
          <span className="mb-1 block text-xs font-semibold text-ink">{label}</span>
          <span className="block whitespace-pre-wrap tabular-nums">{lines.join('\n')}</span>
        </span>
      ))}
      <span className="block text-xs text-muted">{hours.source}</span>
    </div>
  );
}
