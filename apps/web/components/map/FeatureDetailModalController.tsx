'use client';

import { featureCategory } from '@/lib/mobility';
import { useFeatureWeather } from '@/lib/useFeatureWeather';
import { WeatherBadge } from '@/components/weather/WeatherBadge';
import { WeatherForecastBody } from '@/components/weather/WeatherForecastPopup';
import { useShowHeritageZones } from '@/lib/heritageZones';
import { useDetailSteps, type DetailSteps } from '@/lib/useDetailSteps';
import type { StationTrail } from '@/lib/useStationTrail';
import { StationLineMark } from '@/components/map/StationTimetables';
import { stationLines } from '@/components/map/TransportPlaceInsights';
import { useState } from 'react';
import { SkyRow } from '@/components/sky/SkyContext';
import { DetailPanel, MapDetailContent } from '@/components/map/DetailPanel';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';
import { SafetyNotices } from '@/components/map/PlaceInfo';
import { LandslideNotice } from '@/components/map/LandslideNotice';
import { useFeatureDetailCard, type EnrichmentProvider } from '@/lib/useFeatureDetailCard';

/**
 * Feature 상세 컨테이너(TDR, ADR-056, F5). 마커 팝업의 "상세보기"가 열고, `useFeatureDetailCard`로
 * detail-card를 로드해 `DetailPanel` + `FeatureDetailCardBody`를 조립한다. 옵트인 enrichment
 * 요청 상태를 여기서 관리한다. 양 지도(FeatureMapView/TripMapView)가 공용으로 소비한다.
 */
export interface FeatureDetailModalControllerProps {
  /** null이면 모달을 닫는다(열림 = featureId != null). */
  featureId: string | null;
  /** detail-card 로드 전/이름 부재 시 표시할 제목(마커 title). */
  fallbackTitle?: string;
  /** 행사처럼 장소(place)가 아닌 종류도 날씨를 보인다. 출발 전에 확인할 장소는 이 값과 상관없이 보인다. */
  weatherForAnyKind?: boolean;
  /** 옆 역으로 옮겨 간 길(`useStationTrail(featureId)`). */
  trail: StationTrail;
  onClose: () => void;
}

const ENRICH_PROVIDERS: EnrichmentProvider[] = ['kakao', 'naver'];

export function FeatureDetailModalController({
  featureId: rootId,
  fallbackTitle,
  weatherForAnyKind = false,
  trail,
  onClose,
}: FeatureDetailModalControllerProps) {
  const featureId = trail.current?.featureId ?? rootId;
  const steps = useDetailSteps(featureId);
  if (featureId == null) return null;
  return (
    <DetailPanel steps={steps} trail={trail} onClose={onClose} testId="feature-detail-modal">
      <FeatureDetailContent
        key={featureId}
        featureId={featureId}
        fallbackTitle={trail.current?.name ?? fallbackTitle}
        weatherForAnyKind={weatherForAnyKind}
        steps={steps}
        trail={trail}
      />
    </DetailPanel>
  );
}

/** `DetailPanel` 안에 그리는 장소 하나. 장소마다 새로 만들어 앞 장소의 상태가 남지 않게 한다(`key`). */
export function FeatureDetailContent({
  featureId,
  fallbackTitle,
  weatherForAnyKind = false,
  steps,
  trail,
}: Pick<FeatureDetailModalControllerProps, 'fallbackTitle' | 'weatherForAnyKind'> & {
  featureId: string;
  steps: DetailSteps;
  trail: StationTrail;
}) {
  const [providers, setProviders] = useState<EnrichmentProvider[]>([]);
  const { card, loading, error } = useFeatureDetailCard(featureId, providers);
  const enrichmentRequested = providers.length > 0;

  const category = featureCategory(card);
  const title = card?.name || fallbackTitle || '장소';
  const weather = useDetailWeather(featureId, card, weatherForAnyKind);
  useShowHeritageZones(card);
  const { weatherRef, weatherButtonRef, openWeather, closeWeather } = steps;
  return (
    <MapDetailContent
      steps={steps}
      title={title}
      titleMark={<StationLineMark lines={stationLines(card)?.lines ?? []} />}
      category={category || undefined}
      subtitle={card?.address_line || undefined}
      headerAction={
        <WeatherBadge
          card={weather}
          variant="pill"
          buttonRef={weatherButtonRef}
          onOpen={openWeather}
        />
      }
      loading={loading && card == null}
      error={error && card == null ? error : undefined}
    >
      <LandslideNotice card={card} className="mb-3" />
      <SafetyNotices card={card} alertCheck={weather?.alert_check} className="mb-3" />
      {card && (
        <FeatureDetailCardBody
          card={card}
          headerCategory={category ?? null}
          enrichmentRequested={enrichmentRequested}
          enriching={loading && enrichmentRequested}
          onLoadEnrichment={() => setProviders(ENRICH_PROVIDERS)}
          trail={trail}
        />
      )}
      {card?.coord && (
        <div className="mt-3 border-t border-hairline pt-3">
          <SkyRow
            place={{ name: title, lat: card.coord.lat, lon: card.coord.lon, date: null }}
            note="오늘"
            testId="feature-rise-set"
          />
        </div>
      )}
      {weather && (
        <section
          ref={weatherRef}
          tabIndex={-1}
          aria-label="날씨·예보"
          className="mt-3 border-t border-hairline pt-3 outline-hidden"
          data-testid="feature-detail-weather"
        >
          <WeatherForecastBody card={weather} onClose={closeWeather} />
        </section>
      )}
    </MapDetailContent>
  );
}

/**
 * 미리보기의 선택이 풀려도 남게 상세가 직접 읽는다. 5분 캐시라 미리보기가 읽은 것을 그대로 쓴다.
 *
 * 탐방로처럼 장소가 아니어도 출발 전에 확인할 곳이면 묻는다. 여는 화면이 값을 넘기지 않아도 기상특보가 빠지지 않는다.
 */
function useDetailWeather(
  featureId: string,
  card: ReturnType<typeof useFeatureDetailCard>['card'],
  anyKind: boolean,
) {
  const wanted = anyKind || card?.kind === 'place' || card?.safety_available;
  return useFeatureWeather(wanted ? featureId : null, card?.coord);
}
