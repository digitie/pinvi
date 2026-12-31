'use client';

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  MapPin,
  Star,
} from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { DISCOVERY_PHOTOS } from '@/lib/discoveryPhotos';
import type { LandingPhoto } from '@/lib/landing/spots';
import type { LandingView } from '@/lib/landing/view';
import styles from './landing.module.css';

const PHOTO: Record<LandingPhoto, { height: number; alt: string; label: string }> = {
  light: {
    height: 513,
    alt: '2023년 광화문광장의 서울빛초롱축제. 밤거리에 용 모양 등이 켜져 있다.',
    label: '2023년 사진',
  },
  palace: { height: 540, alt: '경복궁 근정전', label: '사진' },
};
const COPY = {
  festival: {
    lead: '전국에서 열리는 축제부터 둘러보세요. 가입하지 않아도 볼 수 있어요.',
    list: '축제 목록 보기',
    noun: '축제',
    source: '축제 정보: 한국관광공사. 지도: Natural Earth',
  },
  place: {
    lead: '전국의 추천여행지부터 둘러보세요. 가입하지 않아도 볼 수 있어요.',
    list: '추천여행지 보기',
    noun: '장소',
    source: '지도: Natural Earth',
  },
};
/** 지도 위 자리(도). 화면 길이는 CSS의 배율 `--s`가 정한다. */
const at = (x: number, y: number) => ({ '--x': x, '--y': y }) as CSSProperties;
const iconButton =
  'focus-ring grid size-12 place-items-center rounded-full text-ink hover:bg-surface-soft';

/** 첫 화면 머리 — 전국 지도에서 축제(없으면 추천여행지)를 고르면 카드가 바뀐다. */
export function LandingHero({
  kind,
  placed,
  provinces,
}: Pick<LandingView, 'kind' | 'placed' | 'provinces'>) {
  const [index, setIndex] = useState(0);
  const copy = COPY[kind];
  const spot = placed[index]?.spot;
  const photo = spot?.photo;
  const credit = photo ? DISCOVERY_PHOTOS[photo] : null;
  const move = (delta: number) => setIndex((i) => (i + placed.length + delta) % placed.length);
  const DetailIcon = kind === 'festival' ? CalendarDays : Info;

  return (
    <section className={styles.hero} aria-labelledby="landing-title" data-testid="home-hero">
      {/* 64rem부터는 지도 위에 겹친다. 빈 자리가 지도 점을 가로막지 않게 링크만 누름을 받는다. */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-6 pt-10 lg:pointer-events-none lg:pt-16">
        <h1
          id="landing-title"
          className="text-4xl font-bold leading-[1.18] tracking-tight text-balance md:text-5xl md:leading-[1.14] lg:text-4xl xl:text-5xl"
        >
          지도에서 고르고 <br className="md:hidden lg:inline" />
          날짜별로 짜는 <br />
          국내 여행
        </h1>
        <p className="mt-4 max-w-[26rem] text-lg leading-relaxed text-body lg:max-w-[15.5rem] lg:text-base xl:max-w-[20rem] xl:text-lg">
          {copy.lead}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 *:pointer-events-auto lg:flex-col lg:items-start">
          <ButtonLink href="/signup" size="lg" className="max-[20rem]:px-3!">
            무료로 시작하기
          </ButtonLink>
          <a
            href="#list"
            className="focus-ring inline-flex min-h-12 items-center rounded-sm font-semibold underline decoration-muted underline-offset-4 hover:decoration-ink"
          >
            {copy.list}
          </a>
        </div>
      </div>

      <div className={styles.map} role="group" aria-label={`${copy.noun} 위치`}>
        <svg className={styles.land} viewBox="0 0 1130 810" aria-hidden="true" focusable="false">
          <use href="/landing/korea.svg#far" className="fill-map-far" />
          <use
            href="/landing/korea.svg#land"
            className="fill-canvas stroke-map-water"
            strokeWidth={0.7}
          />
          <use
            href="/landing/korea.svg#line"
            className="fill-none stroke-hairline"
            strokeWidth={0.8}
          />
        </svg>
        {provinces.map(({ name, x, y }) => (
          <span
            key={name}
            className={`${styles.province} text-xs text-muted`}
            style={at(x, y)}
            aria-hidden="true"
          >
            {name}
          </span>
        ))}
        {placed.map(({ spot: item, x, y, flip, hideLabel }, i) => (
          <button
            key={item.id}
            type="button"
            className={[
              'focus-ring rounded-full',
              styles.spot,
              flip ? styles.flip : '',
              ...hideLabel.map((tier) => styles[`hide-${tier}`]),
            ].join(' ')}
            style={at(x, y)}
            aria-pressed={i === index}
            aria-label={`${item.name}, ${item.city}`}
            onClick={() => setIndex(i)}
          >
            <span className={styles.dot} aria-hidden="true">
              <Star className="fill-canvas stroke-none" />
            </span>
            <span
              className={`${styles.label} text-xs font-semibold ${i === index ? 'md:text-sm' : ''}`}
              aria-hidden="true"
            >
              {item.name}
            </span>
          </button>
        ))}
      </div>

      {spot ? (
        <article
          className={`${styles.panel} relative z-10 mx-6 mb-8 flex flex-col overflow-hidden rounded-md bg-canvas shadow-card md:mx-0 md:mb-0`}
          aria-label={`고른 ${copy.noun}`}
          data-testid="landing-panel"
        >
          {photo && credit ? (
            // 배포 자산만 쓴다. 이미지 최적화는 앱 전체에서 꺼져 있다.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/discovery/${credit.file}-card.webp`}
              width={720}
              height={PHOTO[photo].height}
              alt={PHOTO[photo].alt}
              className="aspect-video h-auto w-full object-cover object-[50%_40%] md:aspect-[5/2] lg:aspect-video"
            />
          ) : null}
          <div className="px-5 pb-2 pt-4" aria-live="polite">
            <p className="text-sm font-semibold text-marker-p-11">{spot.status}</p>
            <h2 className="text-xl font-bold leading-snug tracking-tight wrap-anywhere">
              {spot.name}
            </h2>
            <dl className="mt-2 grid gap-1 text-sm">
              <div className="flex gap-2">
                <dt className="flex-none pt-0.5 text-muted">
                  <DetailIcon className="size-4" aria-hidden="true" />
                  <span className="sr-only">{kind === 'festival' ? '기간' : '소개'}</span>
                </dt>
                <dd className="min-w-0 tabular-nums">{spot.detail}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="flex-none pt-0.5 text-muted">
                  <MapPin className="size-4" aria-hidden="true" />
                  <span className="sr-only">장소</span>
                </dt>
                <dd className="min-w-0">{spot.place}</dd>
              </div>
            </dl>
            {photo && credit ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {PHOTO[photo].label}{' '}
                <a
                  className="focus-ring underline underline-offset-2"
                  href={`https://commons.wikimedia.org/wiki/File:${credit.source}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  {credit.credit}
                </a>
                ,{' '}
                <a
                  className="focus-ring underline underline-offset-2"
                  href={credit.url}
                  rel="noreferrer"
                  target="_blank"
                >
                  {credit.license}
                </a>
                . 일부 영역 표시
              </p>
            ) : null}
            {spot.url ? (
              <a
                className="focus-ring inline-flex min-h-12 items-center gap-1 rounded-sm text-sm font-semibold underline decoration-border-strong underline-offset-4 hover:decoration-ink"
                href={spot.url}
                rel="noreferrer"
                target="_blank"
              >
                공식 홈페이지
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(새 창)</span>
              </a>
            ) : null}
          </div>
          {/* 좁은 화면에서는 카드 높이가 바뀌어도 버튼이 제자리에 있게 위에 둔다. */}
          <div className="order-first flex items-center justify-between border-b border-hairline-soft py-1 pl-5 pr-2 md:order-none md:mt-auto md:border-b-0 md:border-t">
            <span className="text-sm tabular-nums text-muted">
              {index + 1} / {placed.length}
            </span>
            <span className="flex">
              <button
                type="button"
                className={iconButton}
                aria-label={`이전 ${copy.noun}`}
                onClick={() => move(-1)}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={iconButton}
                aria-label={`다음 ${copy.noun}`}
                onClick={() => move(1)}
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </span>
          </div>
        </article>
      ) : null}
      <p
        className={`${styles.source} relative z-10 mx-auto w-full max-w-6xl pointer-events-none px-6 pb-4 text-xs text-muted md:pt-3 lg:absolute`}
      >
        {copy.source}
      </p>
    </section>
  );
}
