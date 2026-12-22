'use client';

import { featureCategory } from '@/lib/mobility';
import { useFeatureWeather } from '@/lib/useFeatureWeather';
import { WeatherBadge } from '@/components/weather/WeatherBadge';
import { WeatherForecastBody } from '@/components/weather/WeatherForecastPopup';
import { leaveSection, revealSection } from '@/lib/detailSection';
import { StationLineMark } from '@/components/map/StationTimetables';
import { stationLines } from '@/components/map/TransportPlaceInsights';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { useRef, useState } from 'react';
import { FeatureDetailModal } from '@/components/map/FeatureDetailModal';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';
import { useFeatureDetailCard, type EnrichmentProvider } from '@/lib/useFeatureDetailCard';

/**
 * Feature 상세 모달 컨테이너(TDR, ADR-056, F5). 마커 팝업의 "상세보기"가 열고, `useFeatureDetailCard`로
 * detail-card를 로드해 `FeatureDetailModal` + `FeatureDetailCardBody`를 조립한다. 옵트인 enrichment
 * 요청 상태를 여기서 관리한다. 양 지도(FeatureMapView/TripMapView)가 공용으로 소비한다.
 */
export interface FeatureDetailModalControllerProps {
  /** null이면 모달을 닫는다(열림 = featureId != null). */
  featureId: string | null;
  /** detail-card 로드 전/이름 부재 시 표시할 제목(마커 title). */
  fallbackTitle?: string;
  weather?: FeatureWeatherCard | null;
  onClose: () => void;
}

const ENRICH_PROVIDERS: EnrichmentProvider[] = ['kakao', 'naver'];

export function FeatureDetailModalController({
  featureId,
  fallbackTitle,
  weather: previewWeather,
  onClose,
}: FeatureDetailModalControllerProps) {
  const [providers, setProviders] = useState<EnrichmentProvider[]>([]);
  // feature가 바뀌면 enrichment 요청 상태를 초기화(새 장소는 내부 정보만으로 시작).
  // effect 대신 렌더 중 조정(react-hooks/set-state-in-effect가 막는 effect 내부 동기 setState를 피한다).
  const [prevFeatureId, setPrevFeatureId] = useState(featureId);
  if (featureId !== prevFeatureId) {
    setPrevFeatureId(featureId);
    setProviders([]);
  }

  const { card, loading, error } = useFeatureDetailCard(featureId, providers);
  const enrichmentRequested = providers.length > 0;

  const category = featureCategory(card);
  const title = card?.name || fallbackTitle || '장소';
  const weather = useDetailWeather(featureId, card, previewWeather);
  const weatherRef = useRef<HTMLElement>(null);
  const weatherButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <FeatureDetailModal
      open={featureId != null}
      title={title}
      titleMark={<StationLineMark lines={stationLines(card)?.lines ?? []} />}
      subtitle={category || undefined}
      headerAction={
        <WeatherBadge
          card={weather ?? null}
          variant="pill"
          buttonRef={weatherButtonRef}
          onOpen={() => revealSection(weatherRef)}
        />
      }
      loading={loading && card == null}
      error={error && card == null ? error : undefined}
      onClose={onClose}
    >
      {card && (
        <FeatureDetailCardBody
          card={card}
          headerCategory={category ?? null}
          enrichmentRequested={enrichmentRequested}
          enriching={loading && enrichmentRequested}
          onLoadEnrichment={() => setProviders(ENRICH_PROVIDERS)}
        />
      )}
      {weather && (
        <section
          ref={weatherRef}
          tabIndex={-1}
          aria-label="날씨·예보"
          className="mt-3 border-t border-hairline pt-3 outline-hidden"
          data-testid="feature-detail-weather"
        >
          <WeatherForecastBody
            card={weather}
            onClose={() => leaveSection(weatherRef, weatherButtonRef)}
          />
        </section>
      )}
    </FeatureDetailModal>
  );
}

function useDetailWeather(
  featureId: string | null,
  card: ReturnType<typeof useFeatureDetailCard>['card'],
  previewWeather: FeatureWeatherCard | null | undefined,
) {
  const loadedWeather = useFeatureWeather(
    previewWeather === undefined && card?.kind === 'place' ? featureId : null,
    card?.coord,
  );
  return previewWeather === undefined ? loadedWeather : previewWeather;
}
