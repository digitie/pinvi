'use client';

import { publicApi } from '@pinvi/api-client';
import type { PublicFestivalView } from '@pinvi/schemas';
import { ChevronLeft, ChevronRight, MapPin, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { sharedApiClient } from '@/lib/api';

const photos = {
  guard: {
    file: 'guard',
    credit: 'Arthur Chapman',
    source: 'Deoksugungchangingofguard1.jpg',
    license: 'CC BY 2.0',
    url: 'https://creativecommons.org/licenses/by/2.0/',
  },
  light: {
    file: 'light',
    credit: 'Seoul Lantern Festival',
    source: '2023_서울빛초롱축제(광화문).jpg',
    license: 'CC0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  palace: {
    file: 'palace',
    credit: 'Blmtduddl',
    source: 'Gyeongbokgung-GeunJeongJeon.jpg',
    license: 'CC BY-SA 3.0',
    url: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
};
type Slide = { title: string; place: string; detail: string; photo?: typeof photos.palace };
const destinations: Slide[] = [
  {
    title: '경복궁',
    place: '서울 종로구 · 국가유산투어',
    detail: '광화문에서 근정전까지, 궁궐 산책',
    photo: photos.palace,
  },
  {
    title: '원대리 자작나무숲',
    place: '강원 인제군 · 숲 여행',
    detail: '하얀 자작나무 사이로 이어진 숲길',
  },
  {
    title: '덕수궁',
    place: '서울 중구 · 국가유산투어',
    detail: '대한문에서 돌담길까지 걷는 도심 여행',
    photo: photos.guard,
  },
];
function festivalSlide(event: PublicFestivalView): Slide {
  const name = event.festival_name;
  const dates = [...new Set([event.event_start_date, event.event_end_date])].filter(
    (s): s is string => !!s,
  );
  // 공개 축제 목록은 원본 사진을 주지 않는다. 행사와 이용 조건을 확인한 사진만 연결한다.
  const photo = name.includes('서울빛초롱축제')
    ? photos.light
    : name.includes('서울 왕궁수문장 교대의식')
      ? photos.guard
      : undefined;
  return {
    title: name,
    place: event.venue_name || event.road_address || event.jibun_address || '전국 축제·행사',
    detail:
      dates.map((d) => Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8)) + '일').join(' – ') ||
      '일정 확인 중',
    photo,
  };
}
function todayKst() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}
const control =
  'focus-ring grid size-11 place-items-center rounded-full border border-hairline text-ink hover:bg-surface-soft';
function useFestivals() {
  const [day, setDay] = useState(todayKst);
  const [events, setEvents] = useState<PublicFestivalView[] | null>(null);
  useEffect(() => {
    const refresh = () => setDay(todayKst());
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  useEffect(() => {
    let active = true;
    async function load() {
      const year = Number(day.slice(0, 4)),
        month = Number(day.slice(5, 7));
      const api = publicApi(sharedApiClient);
      const items: PublicFestivalView[] = [];
      for (let offset = 0; offset < 2 && items.length < 4; offset++) {
        const date = new Date(Date.UTC(year, month - 1 + offset, 1));
        const page = await api
          .festivalsMonthly({
            year: date.getUTCFullYear(),
            month: date.getUTCMonth() + 1,
            page_size: 50,
            include_months: false,
          })
          .catch(() => null);
        if (!active) return;
        if (!page) break;
        for (const event of page.data.items) {
          if (
            event.event_status === 'ended' ||
            (event.event_end_date && event.event_end_date < day)
          )
            continue;
          if (!items.some((item) => item.feature_id === event.feature_id)) items.push(event);
        }
      }
      if (active) setEvents(items);
    }
    void load();
    return () => {
      active = false;
    };
  }, [day]);
  const festivals = (events ?? [])
    .filter((e) => !e.event_end_date || e.event_end_date >= day)
    .map(festivalSlide)
    .sort((a, b) => Number(!!b.photo) - Number(!!a.photo))
    .slice(0, 8);
  return { festivals, empty: events !== null && festivals.length === 0 };
}

export function LoginDiscovery() {
  const { festivals, empty } = useFestivals();
  const [tab, setTab] = useState(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const rail = useRef<HTMLElement>(null);
  const selected = empty ? 1 : tab;
  const slides = selected === 0 ? festivals : destinations;
  const count = slides.length;
  const current = index % Math.max(count, 1);
  const slide = slides[current];
  const photo = slide?.photo && !failed.includes(slide.photo.file) ? slide.photo : null;
  useEffect(() => {
    if (!playing || count < 2) return;
    const timer = setInterval(() => {
      if (
        document.hidden ||
        rail.current?.querySelector('article:hover') ||
        document.querySelector('main :focus')
      )
        return;
      setIndex((i) => (i + 1) % count);
    }, 5000);
    return () => clearInterval(timer);
  }, [playing, count]);
  function move(delta: number) {
    if (count) setIndex((i) => (i + count + delta) % count);
  }
  return (
    <aside
      ref={rail}
      className="order-last min-w-0 md:order-first md:col-span-6"
      aria-label="여행 소식"
    >
      <div className="mb-3 flex gap-6 border-b border-hairline md:mb-5">
        {['축제·행사', '추천여행지'].map((label, i) => (
          <button
            key={label}
            type="button"
            className={
              'focus-ring min-h-11 border-b-[3px] font-semibold md:py-3 md:text-lg ' +
              (selected === i ? 'border-primary text-ink' : 'border-transparent text-muted')
            }
            aria-pressed={selected === i}
            disabled={i === 0 && empty}
            onClick={() => {
              setTab(i);
              setIndex(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <article
        aria-live={playing ? 'off' : 'polite'}
        className="relative isolate flex h-52 touch-pan-y flex-col justify-end overflow-hidden rounded-2xl bg-ink p-5 text-on-primary md:h-[clamp(360px,50vh,494px)] md:rounded-3xl md:p-8"
        onTouchStart={(e) => {
          const p = e.touches[0];
          touch.current = p ? { x: p.clientX, y: p.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const p = e.changedTouches[0],
            start = touch.current;
          touch.current = null;
          if (!start || !p) return;
          const dx = p.clientX - start.x;
          if (Math.abs(dx) > Math.max(40, Math.abs(p.clientY - start.y))) move(dx < 0 ? 1 : -1);
        }}
      >
        {/* 배포 자산만 사용한다. 링크는 사진 아래 출처에 둔다. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="absolute inset-0 -z-20 size-full object-cover"
          alt=""
          src={'/discovery/' + (photo ? photo.file + '.jpg' : 'mountains.svg')}
          onError={() => {
            if (photo) setFailed((old) => [...old, photo.file]);
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/40 to-transparent"
        />
        {slide ? (
          <>
            <div className="flex items-center gap-1 text-sm font-medium">
              <MapPin aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{slide.place}</span>
            </div>
            <h2 className="my-2 line-clamp-2 text-2xl font-bold tracking-tight break-keep md:text-4xl">
              {slide.title}
            </h2>
            <p className="text-sm md:text-base">{slide.detail}</p>
          </>
        ) : (
          <p>축제·행사를 불러오는 중입니다.</p>
        )}
      </article>
      {count > 1 && (
        <div className="mt-3 flex items-center gap-2 text-sm tabular-nums">
          <span className="font-semibold">{String(current + 1).padStart(2, '0')}</span>
          <div className="h-1 w-16 overflow-hidden rounded-full bg-hairline">
            <div
              className="h-full bg-primary"
              style={{ width: 100 / count + '%', transform: 'translateX(' + current * 100 + '%)' }}
            />
          </div>
          <span className="mr-auto text-muted">{String(count).padStart(2, '0')}</span>
          <button
            type="button"
            className={control}
            aria-label={playing ? '일시정지' : '자동 재생'}
            onClick={() => setPlaying((v) => !v)}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button
            type="button"
            className={control}
            aria-label="이전 슬라이드"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <button
            type="button"
            className={control}
            aria-label="다음 슬라이드"
            onClick={() => move(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
      )}
      {photo && (
        <p className="mt-2 text-xs text-muted">
          사진{' '}
          <a
            className="underline"
            href={'https://commons.wikimedia.org/wiki/File:' + photo.source}
            rel="noreferrer"
            target="_blank"
          >
            {photo.credit}
          </a>{' '}
          ·{' '}
          <a className="underline" href={photo.url} rel="noreferrer" target="_blank">
            {photo.license}
          </a>{' '}
          · 일부 영역 표시
        </p>
      )}
      {empty && <p className="mt-2 text-sm text-muted">지금은 표시할 축제·행사가 없습니다.</p>}
    </aside>
  );
}
