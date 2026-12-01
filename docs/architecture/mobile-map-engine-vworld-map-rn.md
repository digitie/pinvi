# 모바일 지도 엔진 `vworld-map-rn`과 vendored tarball 소비 — 설계 문서

> 이 문서는 **ADR-044**의 세부 설계다. 결정과 상태는 [ADR-044](../decisions.md#adr-044-모바일-지도-엔진은-maplibre-vworld-reactvworld-map-rn이며-vendored-tarball로-소비한다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-044과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-044 결정 N`·`ADR-044 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 모바일 지도 엔진은 `maplibre-vworld-react`(`vworld-map-rn`)이며 vendored tarball로 소비한다

- **상태**: accepted
- **날짜**: 2026-06-16
- **결정자**: 사용자 + Claude

### 컨텍스트

ADR-043의 후속(“모바일 지도 엔진은 별도 ADR로 확정”). 모바일 지도는 별 저장소
`digitie/maplibre-vworld-react`(RN 패키지 `vworld-map-rn`, 공통 `vworld-map-core`)가 소유하며,
`@maplibre/maplibre-react-native` 위에서 VWorld 타일을 표출한다. 이 패키지들은 **의도적으로 npm에
발행하지 않는다**(maplibre-vworld-js와 동일 방침). 따라서 Pinvi가 소비하려면 발행 없이 설치
가능한 경로가 필요하고, npm은 workspace-symlink된 `vworld-map-core`를 단일 tarball로 번들하지
못하므로 `core` + `rn` **두 tarball을 함께 핀**해야 한다(해당 저장소 #2).

### 결정

- 모바일 지도 엔진은 `vworld-map-rn`으로 확정한다(WebView 임베드 대안 폐기).
- 소비는 **vendored tarball**(`apps/mobile/vendor/vworld-map-{core,rn}-<ver>.tgz`)을 `file:`
  의존으로 핀한다. `core`/`rn` 두 개를 함께 핀해 `rn`의 `vworld-map-core` 의존을 top-level에서
  만족시킨다. CI(`npm ci`)가 네트워크/외부 release asset에 의존하지 않고 self-contained.
- VWorld 키는 ADR-043대로 **server-issued** — `GET /mobile/vworld/token`으로 받아
  `VWorldMapView`의 `apiKey`로 주입한다. 앱에 키를 번들하지 않는다.
- `@maplibre/maplibre-react-native`는 네이티브 모듈이므로 config plugin을 `app.json`에 추가하고,
  지도 화면은 **EAS Dev Client 빌드에서만** 동작한다(Expo Go 미사용, ADR-043).
- 라이브러리 변경이 필요하면 `maplibre-vworld-react`에 이슈→PR→머지 후 tarball을 재pack해 핀을
  갱신한다(예: 본 라운드의 #21 markers color parity).

### 근거

- npm 미발행은 상위 라이브러리 방침이고, vendored tarball은 외부 release asset URL보다 CI
  재현성이 높다(블롭이 repo에 self-contained, lockfile integrity로 고정).
- `vworld-map-rn`은 `tileUrlTransform`(키 주입 훅)·controlled camera(`flyTo`/`fitBounds`)·
  도메인 프리미티브(Place/Price/Weather/Cluster)·Marker prop parity를 제공해 ADR-043 키 정책과
  Pinvi 마커 팔레트를 만족한다(해당 저장소 #3/#8/#5/#6/#10 해소 확인).

### 후속

- 트립 POI 16색 마커/클러스터·feature 검색(POI 추가)·VWorld token TTL 갱신을 후속 화면에서 연결.
- 라이브러리 버전 핀 갱신 시 `apps/mobile/vendor/` tarball + lockfile을 함께 갱신한다.

### 참조

- ADR-043, ADR-026(외부 계약), `digitie/maplibre-vworld-react`(#2 git/tarball 설치, #21 markers parity)
- `docs/architecture/expo-implementation-plan.md` §4, `apps/mobile/app/(app)/map.tsx`
