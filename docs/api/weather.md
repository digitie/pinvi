# Weather Map Marker API (`/weather/*`)

지도 weather marker(위치+현재 온도) 전용 endpoint다. `kor-travel-map`을 **전혀
거치지 않는다** — feature가 아니라 `kor-travel-weather`의 location을 직접
노출한다(ADR-068, T-368). T-363 trip view가 확립한 "완전 분리" 원칙을 지도 marker
표면에 적용한 결과다. 설계 정본은
[`docs/integrations/kor-travel-weather.md`](../integrations/kor-travel-weather.md) 현재 계약(ADR-087)을 따른다.
공통 규약 [`common.md`](./common.md).

## 1. 책임

- 본 API는 Pinvi가 제공 — URL/응답 셰입은 본 저장소 소유.
- 서버에서 Weather 서비스 인증으로 관측을 조회한다.
- `pinvi_kor_travel_weather_map_markers_enabled` flag(기본 `false`)가 꺼져 있으면
  항상 빈 목록을 돌려준다 — 지금 운영 중인 `/features/in-bounds`가 `weather` kind를
  기본에서 제외해 마커가 애초에 하나도 안 보이는 것과 관측상 동일하다.

## 2. Endpoint

### 2.1 `GET /weather/markers-in-bounds`

viewport 안 weather marker(위치+현재 온도) 조회. `/features/in-bounds`와 같은
`bbox`/`zoom` 계약을 쓴다(호출부가 `boundsToBbox`/`clampZoom`을 그대로 재사용할 수
있게).

```http
GET /weather/markers-in-bounds?min_lon=126.9&min_lat=37.4&max_lon=127.1&max_lat=37.6&zoom=10&limit=100
Cookie: pinvi_access=...
```

- 지도 범위는 `min_lon`, `min_lat`, `max_lon`, `max_lat` 네 값이다(EPSG:4326). 옛 `bbox`도 받는다(`/features/in-bounds`와 같음).
- zoom은 5~19다. 8 미만에서는 빈 목록을 반환한다.
- limit은 기본 100, 최대 100이다.

응답 200:

```jsonc
{
  "data": {
    "items": [
      {
        "location_id": "airkorea-station-abc",
        "name": "중구",
        "coord": { "lon": 127.0, "lat": 37.5 },
        "temperature_c": 21.5,
        "condition": "cloudy", // sunny | cloudy | rainy | snowy
        "provider": "python-kma-api", // null 가능
      },
    ],
    "zoom": 10,
    "bbox": { "lng_min": 126.9, "lat_min": 37.4, "lng_max": 127.1, "lat_max": 37.6 },
  },
}
```

- **현재 온도를 못 구한 location은 목록에서 제외한다** — 값이 없다고 `0`으로
  가장하지 않는다.
- `condition`은 강수 신호(안전 정규화된 `PRECIP`)가 있을 때만 `rainy`/`snowy`로
  판정하고, 신호가 없으면 항상 `cloudy`다. **`sunny`는 절대 반환하지 않는다** —
  provider마다 하늘상태 코드 체계가 달라 "맑음"을 안전하게 정규화할 방법이 없어서
  근거 없이 단정하지 않는다(`app/services/weather_map_markers.py` 모듈
  docstring).

서비스 클라이언트가 없으면 503 WEATHER_SERVICE_UNAVAILABLE이다.
`kor-travel-weather` 호출 실패도 503으로 degrade한다.

Rate limit: `/features/in-bounds`와 **같은 버킷**(분당 60회, `docs/api/common.md`
§8) — 같은 pan/zoom 이벤트로 병렬 호출되므로 다른 버킷을 쓰면 빠른 팬 중 weather
marker만 조용히 사라진다.

## 3. 영역 조회

Weather GET /v1/service/weather/markers에 영역과 상한을 전달한다. 선택 영역 밖 관측소와 기온 없는 지점은 표시하지 않는다.

## 4. AI agent 작업 가이드

- Pydantic: `app/schemas/weather_map.py`. Zod: `packages/schemas/src/weather-map.ts`.
  `app/schemas/feature.py`/`packages/schemas/src/feature.ts`와는 **의도적으로
  분리**돼 있다 — feature 개념을 참조하지 않는다.
- 서비스는 app/services/weather_map_markers.py, 클라이언트는 app/clients/kor_travel_weather_detail.py의 markers다.
- 라우터: `app/api/v1/weather_markers.py`.
- 프런트: `apps/web/components/map/FeatureMapView.tsx`의 `fetchWeatherMarkers`
  (`fetchInBounds`와 독립된 자체 debounce/abort/cache — 실패해도 장소 마커에
  영향 없음).

## 5. 관련 문서

- ADR-087 및 docs/integrations/kor-travel-weather.md의 현재 계약.
- `docs/api/features.md` §2.1 — `bbox`/`zoom` 계약이 유래한 원본 endpoint.
