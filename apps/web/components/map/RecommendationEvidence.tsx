import type { FeatureDetailCard } from '@pinvi/schemas';
import { Award, ChevronDown, ExternalLink, Landmark, Play } from 'lucide-react';

/** 제목에 든 회차 연도 — "2025~2026 한국관광 100선", "한국관광 100선 2025-2026", "2026년 …". */
const ROUND = /\d{4}(?:\s*[-~–]\s*\d{2,4})?년?/;
const SUMMARY_CLASS =
  'focus-ring group flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-sm [&::-webkit-details-marker]:hidden';
const ICON_CLASS = 'size-5 shrink-0 text-muted';

function timestamp(seconds: number) {
  const h = Math.floor(seconds / 3600);
  return [...(h ? [h] : []), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

/** 회차만 다른 같은 추천을 한 묶음으로 만든다. 회차가 없는 제목은 그대로 한 묶음이다. */
function recommendationGroups(titles: readonly string[]) {
  const groups = new Map<string, { title: string; round: string }[]>();
  for (const title of titles) {
    const round = ROUND.exec(title)?.[0] ?? '';
    const name = title.replace(round, '').replace(/\s+/g, ' ').trim() || title;
    groups.set(name, [...(groups.get(name) ?? []), { title, round: round || title }]);
  }
  return [...groups].map(([name, rounds]) => ({ name, rounds }));
}

function Recommendation({ name, rounds }: ReturnType<typeof recommendationGroups>[number]) {
  if (rounds.length === 1) {
    return (
      <p className="flex min-h-11 items-center gap-3 font-semibold text-ink">
        <Award className={ICON_CLASS} aria-hidden="true" />
        {rounds[0]!.title}
      </p>
    );
  }
  return (
    <details className="group/rounds">
      <summary className={SUMMARY_CLASS}>
        <Award className={ICON_CLASS} aria-hidden="true" />
        <span className="min-w-0 flex-1 text-body">
          <span className="font-semibold text-ink">{name}</span> · {rounds.length}회 선정
        </span>
        <ChevronDown className={`${ICON_CLASS} group-open/rounds:rotate-180`} aria-hidden="true" />
      </summary>
      <p className="pb-2 pl-8 text-muted">{rounds.map(({ round }) => round).join(' · ')}</p>
    </details>
  );
}

type Video = NonNullable<Extract<FeatureDetailCard, { kind: 'place' }>['videos']>[number];

function RecommendedVideo({ video: { video_id, title, channel, starts } }: { video: Video }) {
  const url = 'https://www.youtube.com/watch?v=' + video_id;
  const at = (start: number) => url + '&t=' + start + 's';
  const [first, ...others] = starts;
  const meta = [channel, first != null && timestamp(first) + '부터'].filter(Boolean).join(' · ');
  return (
    <li>
      <a
        className="focus-ring flex min-h-11 items-center gap-3 rounded-sm py-1"
        href={first == null ? url : at(first)}
        target="_blank"
        rel="noreferrer"
      >
        <Play className={ICON_CLASS} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">
            {title || 'YouTube 영상 보기'}
          </span>
          {meta && <span className="block truncate text-muted">{meta}</span>}
        </span>
        <ExternalLink className={ICON_CLASS} aria-hidden="true" />
        <span className="sr-only">(새 창)</span>
      </a>
      {others.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-1 pl-8 text-muted">
          이어지는 장면
          {others.map((start) => (
            <a
              key={start}
              className="focus-ring inline-flex min-h-11 min-w-11 items-center justify-center tabular-nums text-ink underline"
              href={at(start)}
              target="_blank"
              rel="noreferrer"
            >
              {timestamp(start)}
            </a>
          ))}
        </p>
      )}
    </li>
  );
}

function RecommendedVideos({ videos }: { videos: readonly Video[] }) {
  const [first, ...others] = videos;
  if (!first) return null;
  return (
    <>
      <ul aria-label="추천 영상">
        <RecommendedVideo video={first} />
      </ul>
      {others.length > 0 && (
        <details className="group/videos">
          <summary className={SUMMARY_CLASS + ' pl-8 font-semibold text-ink'}>
            <span className="min-w-0 flex-1">영상 {others.length}편 더 보기</span>
            <ChevronDown
              className={`${ICON_CLASS} group-open/videos:rotate-180`}
              aria-hidden="true"
            />
          </summary>
          <ul aria-label="다른 추천 영상">
            {others.map((video) => (
              <RecommendedVideo key={video.video_id} video={video} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** 추천 근거 — 같은 추천의 여러 회차와 둘째 영상부터는 접는다. 접은 내용은 모두 한 번 눌러 본다. */
export function RecommendationEvidence({ card }: { card: FeatureDetailCard }) {
  const tours = recommendationGroups(card.official_collections ?? []);
  const sources = card.collection_sources ?? [];
  const videos = card.kind === 'place' ? (card.videos ?? []) : [];
  const record = card.kind === 'place' && card.heritage_record;
  if (!tours.length && !videos.length && !record) return null;
  return (
    <section className="text-sm" aria-label="추천 출처" data-testid="recommendation-evidence">
      {tours.map((group) => (
        <Recommendation key={group.name} {...group} />
      ))}
      {tours.length > 0 && sources.length > 0 && (
        <ul
          aria-label="추천 명단의 출처"
          className="flex flex-wrap items-center gap-x-3 pl-8 text-muted"
        >
          {sources.map(({ name, url }) => (
            <li key={name}>
              {url ? (
                <a
                  className="focus-ring inline-flex min-h-11 items-center rounded-sm underline"
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  출처: {name}
                  <span className="sr-only">(새 창)</span>
                </a>
              ) : (
                <>출처: {name}</>
              )}
            </li>
          ))}
        </ul>
      )}
      {record && (
        <div className="flex min-h-11 items-center gap-3 py-1">
          <Landmark className={ICON_CLASS} aria-hidden="true" />
          <p className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">국가유산 등록 자료</span>
            <span className="block text-muted">
              소장 유물일 수도 있어요. 방문 전에 관람할 수 있는지 확인해 주세요.
            </span>
          </p>
        </div>
      )}
      <RecommendedVideos videos={videos} />
    </section>
  );
}
