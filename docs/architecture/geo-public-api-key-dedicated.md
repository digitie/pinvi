# kor-travel-geo 전용 공개 API key — 설계 문서

> 이 문서는 **ADR-075**의 세부 설계다. 결정과 상태는 [ADR-075](../decisions.md#adr-075-kor-travel-geo-공개-api-key는-geo가-발급한-전용-key이며-vworld-key로-fallback하지-않는다-adr-048-대체)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-075과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-075 결정 N`·`ADR-075 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: kor-travel-geo 공개 API key는 geo가 발급한 전용 key이며 VWorld key로 fallback하지 않는다 (ADR-048 대체)

- **상태**: accepted
- **날짜**: 2026-10-14
- **결정자**: 사용자(소유자, "pinvi geo 연동해") + Claude
- **관련**: ADR-048(superseded), ADR-043(모바일 VWorld token), ADR-074(odroid 전환)

### 배경

ADR-048은 geo v2 `key`를 서버 VWorld key와 같은 값으로 쓰고 geo의 `KTG_VWORLD_API_KEY`도 같은 값으로
두기로 했다. 그러나 kor-travel-geo는 `ops.public_api_keys`에 활성 key가 하나라도 있으면 그 표의 key만
받고, `KTG_VWORLD_API_KEY`는 그 표가 비었을 때의 기본값이다(`kortravelgeo/api/public_api_key.py`).
운영 geo에는 Map용 발급 key가 있어 VWorld key는 거부된다. ADR-048 후속 조건("geo가 DB 생성 key만
허용하면 재검토")이 사실상 충족된 상태였다. 동시에 VWorld key는 모바일(`/mobile/vworld/token`)·
브라우저(`NEXT_PUBLIC_VWORLD_API_KEY`)에 노출되므로, geo에 등록하면 geo가 사실상 공개된다.

### 결정

1. Pinvi는 geo가 발급한 전용 key `PINVI_KOR_TRAVEL_GEO_API_KEY`(SecretStr)를 geo `key`로 보낸다.
2. VWorld key로 fallback하지 않는다. 미설정(빈 문자열 포함)이면 geo 호출은 `KorTravelGeoUnavailable`(503 degrade).
3. geo key가 VWorld key와 같으면 기동 검증이 거부한다. geo key는 Map trust-boundary credential 집합에도 들어가
   cache target role token과의 재사용을 막는다.
4. 운영 주입은 Manager compose(pinvi-api 블록)와 저장소 `infra/docker-compose.app.yml` 둘 다 명시 전달한다.
   key 발급·hash 저장·폐기는 kor-travel-geo가 소유한다(Pinvi는 저장하지 않음).

### 결과

- 2026-10-14 odroid geo에서 label `pinvi-api` key를 발급해 n150 Manager root `.env`에 저장했다.
- geo 쪽 `KTG_VWORLD_API_KEY`를 Pinvi key와 맞출 필요가 없어졌다.
