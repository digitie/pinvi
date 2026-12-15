import type { FeatureDetailCard } from '@pinvi/schemas';

function timestamp(seconds: number) {
  const h = Math.floor(seconds / 3600);
  return [...(h ? [h] : []), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function RecommendationEvidence({ card }: { card: FeatureDetailCard }) {
  const tours = card.official_collections ?? [];
  const videos = card.kind === 'place' ? (card.videos ?? []) : [];
  const record = card.kind === 'place' && card.heritage_record;
  if (!tours.length && !videos.length && !record) return null;
  return (
    <section className="my-3 space-y-2 text-sm" aria-label="추천 출처">
      {tours.map((title) => (
        <p key={title} className="font-semibold">
          {title}
        </p>
      ))}
      {record && (
        <p className="text-muted">
          국가유산 등록 자료에는 소장 유물도 포함됩니다. 방문 전 관람 가능 여부를 확인해 주세요.
        </p>
      )}
      {videos.length > 0 && <p className="font-semibold">Concierge 추천 영상 {videos.length}편</p>}
      {videos.map(({ video_id, title, channel, starts }) => {
        const url = 'https://www.youtube.com/watch?v=' + video_id;
        return (
          <div key={video_id}>
            <a
              className="focus-ring font-semibold underline"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {title || 'YouTube 영상 보기'}
            </a>
            {channel && <p className="text-muted">{channel}</p>}
            <div className="flex flex-wrap gap-2">
              {starts.map((start) => (
                <a
                  key={start}
                  className="focus-ring inline-flex min-h-11 items-center px-1 text-primary underline"
                  href={url + '&t=' + start + 's'}
                  target="_blank"
                  rel="noreferrer"
                >
                  {timestamp(start)}
                </a>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
