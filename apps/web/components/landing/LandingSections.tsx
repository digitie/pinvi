import { CloudMoon, CloudSun, ExternalLink, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import type { LandingSpot } from '@/lib/landing/spots';
import type { LandingView } from '@/lib/landing/view';

const container = 'mx-auto w-full max-w-6xl px-6';
const heading = 'text-2xl font-bold leading-snug tracking-tight text-balance md:text-3xl';

/** 좁은 화면에서 권역마다 먼저 보이는 줄 수. */
const NARROW_ROWS = 3;

function SpotRow({ spot, narrowHidden }: { spot: LandingSpot; narrowHidden: boolean }) {
  const body = (
    <>
      <span className="flex items-baseline gap-1.5 font-semibold group-hover:underline group-hover:underline-offset-4">
        {spot.name}
        {spot.url ? (
          <ExternalLink className="size-3 flex-none text-muted" aria-hidden="true" />
        ) : null}
      </span>
      <span className="flex flex-wrap gap-x-3 text-sm text-muted">
        <span>{spot.city}</span>
        <span className="tabular-nums">{spot.detail}</span>
      </span>
    </>
  );
  return (
    <li className={`border-b border-hairline ${narrowHidden ? 'hidden md:block' : ''}`}>
      {spot.url ? (
        <a
          className="focus-ring group block min-h-11 rounded-sm py-3"
          href={spot.url}
          rel="noreferrer"
          target="_blank"
        >
          {body}
          <span className="sr-only">(새 창)</span>
        </a>
      ) : (
        <div className="min-h-11 py-3">{body}</div>
      )}
    </li>
  );
}

/** 권역별 목록 — 지도에 없는 곳까지 글자로 훑는다. */
export function LandingList({
  kind,
  columns,
  range,
}: Pick<LandingView, 'kind' | 'columns' | 'range'>) {
  return (
    <section
      id="list"
      className={`${container} scroll-mt-4 py-16 md:pb-24 md:pt-20`}
      aria-labelledby="landing-list-title"
      data-testid="landing-list"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 id="landing-list-title" className={heading}>
          {kind === 'festival' ? '지금 열리거나 곧 열리는 축제' : '어디로 갈지 고민된다면'}
        </h2>
        {kind === 'festival' ? <p className="text-muted">{range}</p> : null}
      </div>
      <div className="mt-8 grid gap-10 md:grid-cols-2 lg:grid-cols-3 lg:gap-12">
        {columns.map((column) => (
          <div key={column[0]?.region} className="grid content-start gap-10">
            {column.map(({ region, spots }) => (
              <div key={region}>
                <h3 className="border-b-2 border-ink pb-2 text-lg font-bold tracking-tight">
                  {region}
                </h3>
                <ul>
                  {spots.map((spot, i) => (
                    <SpotRow key={spot.id} spot={spot} narrowHidden={i >= NARROW_ROWS} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

interface Stop {
  name: string;
  time: string;
  temperature: number;
  icon: typeof Sun;
  memo?: string;
  budget?: string;
}
/** 직접 만든 예시다. 장소는 실제이고 시각·메모·예산·날씨는 보기로 적은 값이다. */
const SAMPLE_DAYS: { title: string; color: string; stops: Stop[] }[] = [
  {
    title: '1일차',
    color: 'bg-marker-p-09',
    stops: [
      { name: '감천문화마을', time: '10:30', temperature: 14, icon: Sun },
      {
        name: '자갈치시장',
        time: '13:00',
        temperature: 17,
        icon: Sun,
        memo: '점심은 2층에서 회',
        budget: '예산 40,000 KRW',
      },
      { name: '용두산공원', time: '16:00', temperature: 16, icon: Sun },
    ],
  },
  {
    title: '2일차',
    color: 'bg-marker-p-12',
    stops: [
      { name: '해동용궁사', time: '09:00', temperature: 12, icon: CloudSun },
      {
        name: '해운대해수욕장',
        time: '12:00',
        temperature: 16,
        icon: CloudSun,
        memo: '해운대역에서 걸어서',
      },
      {
        name: '광안리해수욕장',
        time: '19:00',
        temperature: 13,
        icon: CloudMoon,
        memo: '광안대교 야경',
      },
    ],
  },
];

/** 예시 일정 — 고른 곳이 날짜별 일정이 된 모습. */
export function LandingPlan() {
  return (
    <section className="bg-surface-soft" aria-labelledby="landing-plan-title">
      <div
        className={`${container} grid gap-10 py-16 md:pb-24 md:pt-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16`}
      >
        <div>
          <p className="inline-block rounded-sm bg-surface-strong px-2 py-1 text-xs font-semibold text-body">
            예시 일정
          </p>
          <h2 id="landing-plan-title" className={`${heading} mt-3`}>
            고른 곳을 날짜에 담으면 일정이 돼요
          </h2>
          <p className="mt-4 max-w-[26rem] leading-relaxed text-body">
            순서는 끌어서 바꿔요. 장소마다 도착 시각과 메모, 예산을 적고 날씨를 옆에서 봐요.
          </p>
        </div>
        <div className="grid rounded-md bg-canvas shadow-card md:grid-cols-2 md:divide-x md:divide-hairline-soft">
          {SAMPLE_DAYS.map((day) => (
            <div key={day.title} className="p-6">
              <h3 className="pb-4 text-lg font-bold tracking-tight">{day.title}</h3>
              <ol>
                {day.stops.map((stop, i) => (
                  <li
                    key={stop.name}
                    className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-3 pb-6 before:absolute before:bottom-1 before:left-[calc(0.875rem-1px)] before:top-8 before:w-0.5 before:bg-hairline last:pb-0 last:before:hidden"
                  >
                    <span
                      className={`grid size-7 place-items-center rounded-full text-sm font-bold text-on-primary ${day.color}`}
                      aria-hidden="true"
                    >
                      {i + 1}
                    </span>
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                      <div className="min-w-0 flex-1 basis-28">
                        <p className="font-semibold">{stop.name}</p>
                        <p className="text-sm tabular-nums text-muted">{stop.time} 도착</p>
                        {stop.memo ? <p className="mt-1 text-sm text-body">{stop.memo}</p> : null}
                        {stop.budget ? <p className="text-sm text-muted">{stop.budget}</p> : null}
                      </div>
                      <span className="flex items-center gap-1 self-start whitespace-nowrap text-sm tabular-nums">
                        <stop.icon
                          className={`size-4 ${stop.icon === Sun ? 'text-warning-text' : 'text-muted'}`}
                          aria-hidden="true"
                        />
                        <span className="font-bold">{stop.temperature}°</span>
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** 기차역은 지도와 검색에 위치만 있다. 열차 시간표는 없다(역 하나의 일반철도·KTX 시간표를 주는 원천이 없다). */
const TRAIN_DETAIL = 'KTX와 일반열차가 서는 기차역 위치';
/** 배 시간표 화면이 아직 없어 터미널 위치만 적는다. 시간표가 같은 배포에 들어올 때 이 문구만 바꾼다. */
const FERRY_DETAIL = '섬으로 떠나는 여객선터미널 위치';

/** 지도 범례처럼 그린 길. 장식이고 뜻은 글자가 준다. */
const WAYS: { name: string; detail: string; line: ReactNode }[] = [
  {
    name: '도로',
    detail: '주유소와 휴게소 기름값, 고속도로 돌발 상황, 주차장과 전기차 충전소',
    line: (
      <>
        <path d="M0 20H160" strokeWidth={18} />
        <path d="M0 20H160" strokeWidth={2} strokeDasharray="14 10" className="stroke-canvas" />
      </>
    ),
  },
  {
    name: '철도',
    detail: TRAIN_DETAIL,
    line: (
      <>
        <path d="M0 20H160" strokeWidth={3} />
        <path d="M0 20H160" strokeWidth={16} strokeDasharray="3 11" />
      </>
    ),
  },
  {
    name: '배',
    detail: FERRY_DETAIL,
    line: <path d="M0 20q10-14 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0" strokeWidth={3} />,
  },
  {
    name: '공항',
    detail: '오늘 출발·도착편, 주차장 빈자리와 붐비는 시간',
    line: (
      <>
        <path d="M4 34Q80-14 156 34" strokeWidth={2.5} strokeDasharray="7 6" />
        <circle cx="4" cy="34" r="4" className="fill-ink stroke-none" />
        <circle cx="156" cy="34" r="4" className="fill-ink stroke-none" />
      </>
    ),
  },
];

export function LandingWays() {
  return (
    <section
      className={`${container} py-16 md:pb-24 md:pt-20`}
      aria-labelledby="landing-ways-title"
    >
      <h2 id="landing-ways-title" className={heading}>
        가는 길도 지도에서 확인해요
      </h2>
      <dl className="mt-8 border-t-2 border-ink">
        {WAYS.map((way) => (
          <div
            key={way.name}
            className="grid grid-cols-1 gap-2 border-b border-hairline py-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:items-center md:gap-16"
          >
            <dt className="flex items-center gap-5 text-2xl font-bold tracking-tight md:gap-7 md:text-3xl">
              <svg
                viewBox="0 0 160 40"
                className="h-auto w-28 min-w-0 shrink overflow-visible fill-none stroke-ink md:w-40"
                aria-hidden="true"
                focusable="false"
              >
                {way.line}
              </svg>
              <span className="flex-none">{way.name}</span>
            </dt>
            <dd className="max-w-[40rem] text-lg leading-relaxed text-body">{way.detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const ENDINGS = [
  {
    title: '추천 여행을 내 여행으로 가져와요',
    body: '처음부터 짜기 어려우면 추천 여행을 복사해 날짜와 장소를 고쳐 쓰세요.',
  },
  {
    title: '공유 링크로 함께 봐요',
    body: '링크를 받은 사람은 로그인하지 않아도 일정과 지도를 볼 수 있어요. 만료일을 정하거나 언제든 철회할 수 있어요.',
  },
];

export function LandingEnd() {
  return (
    <section className={container} aria-label="함께 쓰기와 시작하기">
      <dl className="border-t border-hairline">
        {ENDINGS.map((item) => (
          <div
            key={item.title}
            className="grid gap-1 border-b border-hairline py-7 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16"
          >
            <dt className="text-xl font-bold tracking-tight">{item.title}</dt>
            <dd className="max-w-[36rem] leading-relaxed text-body">{item.body}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 pb-18 pt-14">
        <p className="text-xl font-semibold tracking-tight text-balance">
          이메일 인증만 하면 바로 여행을 만들 수 있어요.
        </p>
        <ButtonLink href="/signup" variant="secondary" size="lg">
          여행 만들기
        </ButtonLink>
      </div>
    </section>
  );
}
