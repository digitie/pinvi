import type { AlertCheck, InfoSection } from '@pinvi/schemas';
import { kstClock, kstDate } from './transportClock';

/** 기상청 날씨누리. 특보를 확인하지 못했을 때 안내한다. */
export const KMA_SITE_URL = 'https://www.weather.go.kr/';

/** 한국 시각 `1월 2일 06:10`. */
export function kstDayClock(iso: string): string {
  const [, month, day] = kstDate(Date.parse(iso)).split('-').map(Number);
  return `${month}월 ${day}일 ${kstClock(iso)}`;
}

/** "출발 전 확인"을 읽는 중이거나 읽지 못했을 때의 말. */
export const SAFETY_LOADING_TEXT = '출발 전 확인을 불러오는 중';
export const SAFETY_FAILED_TEXT = '탐방로 통제와 산불위험예보를 확인하지 못했습니다.';
export const WILDFIRE_UNREAD_TEXT = '산불위험예보를 확인하지 못했습니다.';

export const ALERT_CHECK_TITLE = '기상특보 확인 안 됨';

/** 접힌 줄에도 마지막으로 확인한 특보 이름을 보인다. */
export function alertCheckLine({ last_success_at, last_alerts }: AlertCheck): string {
  return [`마지막 확인 ${kstDayClock(last_success_at)}`, last_alerts.join(', ')]
    .filter(Boolean)
    .join(' · ');
}

type Day = { day_index: number; date?: string | null; effective_date?: string | null };

/** 특보 안내를 붙일 날. 오늘, 없으면 그 뒤의 첫 날이다. 이미 지난 날 아래에 두면 오늘 일정을 보는 사람이 놓친다. */
export function alertCheckDay(days: readonly Day[], today: string): number | null {
  const date = (day: Day) => day.effective_date ?? day.date;
  return (days.find((day) => (date(day) ?? '') >= today) ?? days[0])?.day_index ?? null;
}

/** 상세의 "기상특보 확인 안 됨" 칸. 다른 칸과 같은 모양으로 그린다. */
export function alertCheckSection(check: AlertCheck): InfoSection {
  const names = check.last_alerts.join(', ');
  const before = names ? `마지막으로 확인했을 때는 ${names}가 있었습니다. ` : '';
  return {
    id: 'alert-check',
    title: ALERT_CHECK_TITLE,
    summary: alertCheckLine(check),
    tone: 'warn',
    blocks: [
      {
        facts: [],
        rows: [],
        days: [],
        bars: [],
        text: `${before}그 뒤에 새로 발표되거나 해제된 특보는 확인하지 못했습니다.`,
        link: { label: '기상청 날씨누리에서 보기', url: KMA_SITE_URL },
      },
    ],
  };
}

/** 이보다 길면 네 줄까지만 보이고 "더 보기"를 둔다. */
const LONG_TEXT_CHARS = 135;

export function infoTextNeedsCollapse(text: string): boolean {
  return text.length > LONG_TEXT_CHARS;
}
