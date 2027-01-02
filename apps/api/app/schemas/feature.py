"""Feature Pydantic schema — `docs/api/features.md`.

kor-travel-map OpenAPI(`openapi.user.json`) 응답을 Pinvi 측 API 응답 schema로 투영한다.
Pinvi는 응답 셰입을 소유하되 **kor_travel_map 실계약 field 명/의미에 정합**한다(ADR-026/030):
평면 `lon`/`lat`(DEC-07→`lon`/`lat` 정렬), 표시명 `name`, 구조화 `address` 객체,
클러스터 자연키 `cluster_key`, 날씨 평탄 `metrics`(+`forecast_style`).

- 사용자에게 노출할 필드만 (PII / 내부 metadata 제외)
- Zod 측 `packages/schemas/src/feature.ts` 와 cross-validation
- `feature_id` 는 불투명 문자열이다(ADR-028 — byte-for-byte 보존, 파싱 금지).
  역사적으로 `make_feature_id` 출력(`f_*`)이었고, Map T-VN-32C(UUID identity
  cutover, Map ADR-068) 이후에는 canonical UUID 문자열 값이 온다 — 두 형태 모두
  불투명하게 다룬다. legacy 참조의 UUID shadow 이관은
  `app.services.feature_uuid_cutover`(검증된 alias map) 소관.
"""

from __future__ import annotations

import math
import uuid
from datetime import date as Date
from datetime import datetime
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, Field, computed_field, model_validator

from app.core.coord_range import SERVICE_AREA_LAT_MAX
from app.core.coord_source import CoordSource
from app.schemas.mobility import ShelterInfo
from app.schemas.place_info import AlertCheck, InfoSection, PlaceArticle, PlacePick

FeatureKind = Literal[
    "place",
    "event",
    "notice",
    "price",
    "weather",
    "route",
    "area",
]
FeatureRequestStatus = Literal["pending", "approved", "rejected", "added", "duplicate"]
FeatureRequestType = Literal["new_place", "correction", "closure"]
# 사용자가 제안 가능한 kind는 사실상 장소/이벤트뿐(notice/price/weather/route/area는 운영 데이터).
FeatureSuggestionKind = Literal["place", "event"]
FeatureRequestCategory = Annotated[str, Field(min_length=1, max_length=80)]


class Coord(BaseModel):
    """EPSG:4326 — `(lon, lat)` 순서, 대한민국 범위 (ADR-018)."""

    lon: float = Field(ge=124.0, le=132.0)
    lat: float = Field(ge=33.0, le=43.0)


ExternalRefProvider = Literal["kakao", "naver"]


class ExternalRef(BaseModel):
    """외부 provider opaque 참조(ADR-054 §7). provider 콘텐츠가 아니라 식별자/딥링크만 저장·전달한다."""

    provider: ExternalRefProvider
    external_id: str = Field(min_length=1, max_length=200)
    deep_link_url: str | None = Field(default=None, max_length=2000)


class BBox(BaseModel):
    """viewport bounding box. `min_lon`…`max_lat`가 규약의 이름이고 `lng_*`, `lat_*`는 옛 이름이다."""

    lng_min: float = Field(ge=124.0, le=132.0)
    lat_min: float = Field(ge=33.0, le=43.0)
    lng_max: float = Field(ge=124.0, le=132.0)
    lat_max: float = Field(ge=33.0, le=43.0)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def min_lon(self) -> float:
        return self.lng_min

    @computed_field  # type: ignore[prop-decorator]
    @property
    def min_lat(self) -> float:
        return self.lat_min

    @computed_field  # type: ignore[prop-decorator]
    @property
    def max_lon(self) -> float:
        return self.lng_max

    @computed_field  # type: ignore[prop-decorator]
    @property
    def max_lat(self) -> float:
        return self.lat_max

    def as_tuple(self) -> tuple[float, float, float, float]:
        return (self.lng_min, self.lat_min, self.lng_max, self.lat_max)


class RouteEndpoint(BaseModel):
    """route 출발·도착 지점 (kor_travel_map `RouteEndpointOut`)."""

    lon: float = Field(ge=-180.0, le=180.0)
    lat: float = Field(ge=-90.0, le=90.0)
    name: str | None = None


class RouteSummary(BaseModel):
    """`kind=route` 요약 (kor_travel_map `RouteSummaryOut`, Map ADR-128).

    등산 코스(`hiking_course`)는 feature 좌표가 곧 `start`다 — 일정 POI 좌표·날씨·일출몰은 그
    좌표(출발점)를 쓴다. `duration_basis='estimated'`이면 화면에 "추정"을 표시한다.
    """

    route_type: str
    route_idx: str | None = None
    route_name: str | None = None
    mountain_name: str | None = None
    dataset_id: str | None = None
    geometry_source: str | None = None
    length_m: float | None = Field(default=None, ge=0)
    duration_minutes: int | None = Field(default=None, ge=0)
    duration_basis: Literal["source", "estimated"] | None = None
    difficulty: str | None = None
    shape: Literal["path", "loop", "network"] | None = None
    start: RouteEndpoint | None = None
    end: RouteEndpoint | None = None

    @classmethod
    def from_kor_travel_map(cls, raw: object) -> RouteSummary | None:
        """Map 응답의 `route`. 필드 하나가 계약을 어기면 **그 필드만** 비운다(웹 zod `.catch`와 같은 규칙).

        `route_type`이 없거나 문자열이 아니면 요약 전체가 None — 요약 하나 때문에 항목을 버리지 않는다.
        Map이 `shape`·`duration_basis`에 값을 더해도(additive) 거리·소요시간은 살아남는다.
        """
        if not isinstance(raw, dict) or not isinstance(raw.get("route_type"), str):
            return None
        cleaned: dict[str, Any] = {"route_type": raw["route_type"]}
        for name in ("length_m", "duration_minutes", "duration_basis", "difficulty", "shape"):
            value = raw.get(name)
            if name == "duration_minutes" and isinstance(value, float) and math.isfinite(value):
                value = round(value)
            cleaned[name] = value
        for name in (
            "start",
            "end",
            "route_idx",
            "route_name",
            "mountain_name",
            "dataset_id",
            "geometry_source",
        ):
            cleaned[name] = raw.get(name)
        for name in list(cleaned):
            if name == "route_type":
                continue
            try:
                cls.__pydantic_validator__.validate_assignment(
                    cls.model_construct(route_type=cleaned["route_type"]), name, cleaned[name]
                )
            except ValueError:
                cleaned[name] = None
        return cls.model_validate(cleaned)


class FeatureSummary(BaseModel):
    """마커/목록 표시용 (in-bounds items / nearby / search 응답).

    kor_travel_map `FeatureSummary`/`NearbyFeatureSummary` 투영. kor_travel_map는 평면 `lon`/`lat`,
    `name`을 주고 `lon`/`lat`/`marker_*`는 nullable. nearby 응답에만 `distance_m`이 채워진다.
    """

    feature_id: str = Field(min_length=1, max_length=200)
    kind: FeatureKind
    name: str
    coord: Coord | None = None  # kor_travel_map lon/lat nullable (point geometry 없는 kind)
    category: str | None = None  # Map 카테고리 코드(필터·마커 계약)
    # 사람이 읽는 카테고리 이름(코드의 잎 단계). 모르면 None — 화면에 코드를 보이지 않는다.
    category_label: str | None = None
    marker_color: str = Field(default="P-13", pattern=r"^P-\d{2}$")  # 16색 P-01~P-16
    marker_icon: str = Field(default="marker", max_length=64)  # maki icon name
    # `status`는 없다. Map 3축 feature state cutover(`1f2bdc3a feat(api): complete feature
    # state cutover`)로 user 표면에서 사라졌고 대체 필드가 없어(lifecycle/publication/quality
    # 3축은 admin 표면 전용) 공개 계약에서도 제거했다(T-VN-42). 재도입 방지는
    # `tests/unit/test_feature_schemas.py`의 필드 집합 등호 게이트가 맡는다.
    distance_m: float | None = None  # nearby 응답에만
    geometry: dict[str, Any] | None = None  # include_geometry로 받은 route/area GeoJSON
    route: RouteSummary | None = None  # kind=route 요약(Map ADR-128)
    # 이 표시가 대신하는 같은 곳의 다른 번호. in-bounds 응답에만 채운다. 그 번호로 담은 곳도 이미 담은 곳이다.
    same_feature_ids: list[str] = Field(default_factory=list)
    # "숲·산"에서 고른 묶음 가운데 이 장소가 든 것. 그 묶음으로 찾은 장소에만 있다.
    forest_group: str | None = Field(default=None, exclude_if=lambda value: value is None)


class FeatureCluster(BaseModel):
    """서버(kor_travel_map) 클러스터 — `cluster_key`는 행정구역 코드(자연키, ADR-048 §3.1)."""

    cluster_key: str
    coord: Coord
    feature_count: int = Field(ge=1)


class FeaturesInBoundsResponse(BaseModel):
    """viewport 응답 — 개별 feature(`items`) + 서버 cluster(`clusters`) 혼합.

    클러스터링은 kor_travel_map 서버 책임(`cluster_unit`/`zoom`). granularity는
    `meta.cluster.cluster_unit`로 오므로 `cluster_unit`에 투영한다.
    """

    items: list[FeatureSummary] = Field(default_factory=list)
    clusters: list[FeatureCluster] = Field(default_factory=list)
    cluster_unit: str | None = None  # sido | sigungu | eupmyeondong | individual
    truncated: bool = False  # Map이나 forest의 상한에서 잘린 결과임을 보존한다.
    # "숲·산"으로 고른 장소가 많아 일부만 들었다. 묶음의 수도 실제보다 적다.
    forest_truncated: bool = False
    # 답하지 못해 빠진 출처(통합 검색과 같은 이름). forest가 답하지 않으면 `features`다.
    degraded_sources: list[str] = Field(default_factory=list)
    zoom: int
    bbox: BBox


class FeatureDetail(BaseModel):
    """상세 응답 — `GET /features/{id}` (kor_travel_map `FeatureDetailResponse` 투영)."""

    feature_id: str = Field(min_length=1, max_length=200)
    kind: FeatureKind
    name: str
    coord: Coord | None = None
    category: str | None = None  # Map 카테고리 코드
    category_label: str | None = None  # 표시용 카테고리 이름(잎 단계)
    address: dict[str, Any] | None = None  # 구조화 주소 객체 (kor_travel_map 원본)
    legal_dong_code: str | None = None  # 법정동 코드
    sido_code: str | None = None
    sigungu_code: str | None = None
    marker_color: str = Field(default="P-13", pattern=r"^P-\d{2}$")
    marker_icon: str = Field(default="marker", max_length=64)
    urls: dict[str, Any] = Field(default_factory=dict)  # homepage/sns/review 등
    detail: dict[str, Any] = Field(default_factory=dict)  # kind별 PlaceDetail 등
    route: RouteSummary | None = None  # kind=route 요약(Map ADR-128)
    updated_at: datetime


class ExternalEnrichment(BaseModel):
    """detail-card의 옵트인 외부 enrichment 1행(ADR-054/056, display-only, 비영속).

    match-confidence가 임계 미만이면 `matched=False`로 두어 오귀속(엉뚱한 전화/URL)을 막고
    "일치하는 외부 정보 없음"을 표시하게 한다. 가시적 attribution + back-link(`provider_url`)는 필수.
    """

    provider: ExternalRefProvider
    matched: bool = False
    name: str | None = None
    address: str | None = None
    phone: str | None = None
    provider_url: str | None = None
    external_id: str | None = None


class CollectionSource(BaseModel):
    """추천 명단을 만든 곳."""

    name: str
    url: str | None = None


class ContainingArea(BaseModel):
    """feature 대표점을 덮는 Map 공개 area 1건(국립공원·보호지역·위험지역 …).

    Map `GET /v1/features/{id}/containing-areas` 투영. `area_kind`가 `hazard_zone`이면 화면은
    경고 스타일로 그린다. 작은 면(가장 구체적인 구역) 먼저.
    """

    feature_id: str = Field(min_length=1, max_length=200)
    name: str = Field(min_length=1, max_length=200)
    area_kind: str = Field(min_length=1, max_length=64)
    # 지정 종류의 표시 이름(Map category 잎 이름 — 도립·군립공원·명승…). 모르면 null. 코드는 싣지 않는다.
    category_label: str | None = Field(default=None, max_length=200)


class PlaceVideo(BaseModel):
    video_id: str
    title: str | None
    channel: str | None
    starts: list[int]


class DetailCardBase(BaseModel):
    """kind별 detail-card 공통 필드(일반 사용자 노출용). 원본 detail/urls dict는 노출하지 않는다."""

    feature_id: str = Field(min_length=1, max_length=200)
    name: str
    coord: Coord | None = None
    category: str | None = None  # Map 카테고리 코드
    category_label: str | None = None  # 표시용 카테고리 이름(잎 단계) — 화면은 이것만 쓴다
    address_line: str | None = None  # 서버가 정규화한 한 줄 주소
    marker_color: str = Field(default="P-13", pattern=r"^P-\d{2}$")
    marker_icon: str = Field(default="marker", max_length=64)
    homepage_url: str | None = None
    official_collections: list[str] = Field(default_factory=list)
    collection_sources: list[CollectionSource] = Field(default_factory=list)
    # 옵트인 enrichment 결과. degraded_providers는 외부 provider와 category_labels 저하를 표시한다.
    enrichment: list[ExternalEnrichment] = Field(default_factory=list)
    degraded_providers: list[str] = Field(default_factory=list)
    # 이 장소를 덮는 국립공원·보호지역·위험지역(`pinvi_map_containing_areas_enabled` 켜졌을 때만).
    containing_areas: list[ContainingArea] = Field(default_factory=list)
    # 원천에서 사라진 것을 확인한 날(KST). 숲·산 장소만 있다(ADR-088). 나머지 값은 마지막으로 받은 내용이다.
    closed_on: Date | None = Field(default=None, exclude_if=lambda value: value is None)
    # 산사태 예보를 물어볼 장소인가. 웹은 true일 때만 `/features/{id}/landslide-notice`를 부른다.
    landslide_notice_available: bool = Field(default=False, exclude_if=lambda value: not value)
    # 출발 전에 확인할 것을 물어볼 장소인가. 웹은 true일 때만 `/features/{id}/safety`를 부른다.
    safety_available: bool = Field(default=False, exclude_if=lambda value: not value)
    # 다른 기관의 자료(`docs/design/new-source-data.md`). 서버가 칸과 문구를 만들고 화면은 그대로 그린다.
    picks: list[PlacePick] = Field(default_factory=list, exclude_if=lambda value: not value)
    info_sections: list[InfoSection] = Field(
        default_factory=list, exclude_if=lambda value: not value
    )
    # 한국민족문화대백과사전의 글. 있으면 위키백과 대신 보인다.
    article: PlaceArticle | None = Field(default=None, exclude_if=lambda value: value is None)
    # 국가유산 지정·보호구역이 있다. 웹은 true일 때만 `/features/{id}/heritage-zones`를 부른다.
    heritage_zones_available: bool = Field(default=False, exclude_if=lambda value: not value)
    # 국립공원의 번호(`jirisan`). 주차장처럼 공원에 붙는 다른 자료를 찾는 데 쓴다.
    park_id: str | None = Field(default=None, exclude_if=lambda value: value is None)


KoglType = Literal[0, 1, 2, 3, 4]
"""공공누리 유형 0~4(kogl.or.kr `licenseType{0..4}.do`). 3·4유형은 변경금지, 2·4유형은 상업적 이용금지."""

IntroductionProvider = Literal[
    "tourapi",
    "krheritage",
    "datagokr_museum",
    "krforest_recreation_forest",
    # Map 2차 원천(ADR-085): 관광사진 갤러리만 있는 place(Map ADR-130 결정 8 — 저장값이 아닌 공개 읽기 투영),
    # 고캠핑 캠핑장(ADR-130 결정 10·11), 해양수산부 해수욕장(ADR-129).
    "tourapi_photo_gallery",
    "gocamping",
    "mof_beach",
]
"""출처 소개·이용 안내를 만든 원천 — Map `PlaceVisitorInfo.source`(ADR-126)와 같은 값."""


class SourceImage(BaseModel):
    """출처 원본 이미지 1장. 원본 URL을 그대로 보여 주고 원본으로 연결한다(서버 가공·썸네일 없음).

    공공누리 표시와 출처는 이미지마다 다르다(대표 사진 제3유형, 갤러리 제1유형 등 — 관광사진은 촬영자까지) —
    화면은 이미지마다 붙인다.
    """

    url: str = Field(max_length=2048)  # https 원본 — 화면은 이 주소를 그대로 쓴다
    alt: str = Field(max_length=200)
    # 공공누리 출처표시(ADR-085) — 약관 예시 `'저작물명(작성자:OOO)'` + 기관명·누리집. 화면은 이미지마다
    # `'{title}'(작성자: {author}) · 출처: {attribution}, {누리집 링크} · {공공누리 유형 링크}`로 붙인다.
    # title = 저작물명(원천 이미지 이름 — 관광사진 제목), author = 작성자(관광사진 촬영자).
    title: str | None = Field(default=None, max_length=200)
    author: str | None = Field(default=None, max_length=200)
    # 이 이미지의 출처 기관 — 지금은 "한국관광공사"뿐. 소개문 출처(`SourceIntroduction.attribution` — 국가유산청
    # 등)와 다를 수 있어 이미지마다 둔다.
    attribution: str = Field(max_length=200)
    kogl_type: KoglType
    # 변경금지(제3·4유형)면 true. 화면은 유형과 상관없이 모든 출처 이미지를 크롭·필터 없이 원본 비율
    # (object-fit: contain, `@pinvi/domain` SOURCE_IMAGE_FIT — ADR-080)로만 그린다.
    no_derivatives: bool
    license_label: str = Field(max_length=100)
    license_url: str = Field(max_length=200)  # kogl.or.kr 유형 설명


class UnverifiedSourceImage(BaseModel):
    """이용 조건(공공누리 유형)을 확인하지 못한 출처 원본 이미지 1장 — 내부 테스트 단계 한정.

    Map `visitor_info.unverified_images`(Map ADR-126 개정 2026-11-29, 국가유산)의 투영이다. 공공누리 표시가 없으므로
    `SourceImage`(유형 확인)와 섞지 않는다 — 그 목록을 읽는 옛 화면이 유형 확인된 이미지로 그리지 않게.
    화면은 이미지마다 `attribution`(출처)과 `notice`(유형 미확인 안내)를 붙이고, 조건을 모르므로 가장 엄격하게
    크롭·필터·오버레이 없이 원본 비율(object-fit: contain)로만 그린다(`no_derivatives`는 늘 true).
    """

    url: str = Field(max_length=2048)  # https 원본 — 화면은 이 주소를 그대로 쓴다
    alt: str = Field(max_length=200)
    attribution: str = Field(max_length=100)  # 원천별로 PinVi가 고정한 출처 문구
    notice: str = Field(max_length=100)  # "공공누리 유형 확인 중" 같은 화면 문구
    # 원천 이용 조건 코드 원값(국가유산 `imageNuri`) — 해석하지 않는다.
    source_license_code: str | None = Field(default=None, max_length=64)
    no_derivatives: Literal[True] = True


class SourceIntroduction(BaseModel):
    """출처가 준 장소 소개 — 소개문·원본 이미지(갤러리)·출처 표시. 출처 표시는 화면 필수 항목이다.

    `overview`는 서버가 HTML을 걷어 낸 평문이고(줄바꿈 보존), 화면은 텍스트로만 그린다.
    `attribution`은 원천별로 PinVi가 고정한 출처 문구다(Map 값으로 바꿔 달지 않는다) — 소개문의 출처다.
    이미지의 출처는 이미지마다(`images[].attribution`) 따로 있다(국가유산 소개문 + 관광사진처럼 다를 수 있다).
    """

    provider: IntroductionProvider
    attribution: str = Field(max_length=100)
    reference_date: Date | None = None  # 원천 기준일(있을 때)
    overview: str | None = Field(default=None, max_length=20000)
    images: list[SourceImage] = Field(default_factory=list, max_length=10)
    # 10장 상한으로 싣지 못한 유형 확인 이미지 수(ADR-085) — 화면은 "사진 N장 더 있음"을 보인다.
    images_omitted: int = Field(default=0, ge=0)
    # 공공누리 유형 미확인 이미지(국가유산, 내부 테스트 단계 — `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`). 화면은
    # `images` 뒤에 이어 그린다. 이 필드를 모르는 옛 클라이언트는 무시해 그리지 않는다(fail-closed).
    unverified_images: list[UnverifiedSourceImage] = Field(default_factory=list, max_length=10)
    # deprecated — #809 클라이언트 호환용. 첫 이미지의 공공누리 표시(이미지가 없으면 null). 새 화면은
    # `images[].kogl_type`·`license_label`·`license_url`을 이미지마다 쓴다. 옛 빌드가 사라지면 지운다.
    kogl_type: KoglType | None = None
    license_label: str | None = Field(default=None, max_length=100)
    license_url: str | None = Field(default=None, max_length=200)


TextLicenseKind = Literal["cc_by_sa_4_0"]
"""보조 소개 본문의 텍스트 라이선스(Map `TextContentLicense.kind`). 공공누리(`KoglType`)와 섞지 않는다."""


class IntroductionSupplement(BaseModel):
    """원천 소개를 덮지 않는 보조 소개 1건 — 지금은 한국어 위키백과 문서 도입부 발췌(Map ADR-131, PinVi ADR-082).

    `description`은 위키백과 도입부 평문 원문이다(요약·재작성·번역 없음, 줄바꿈 보존) — 화면은 텍스트로만
    그리고 다른 글과 한 문단으로 합치지 않는다. CC BY-SA 4.0 의무로 화면은 본문과 함께 `attribution`(그대로 —
    변경 표시 "문서 도입부 발췌(평문)" 포함)을 **보여 준 판** 링크(`revision_url`)로, 라이선스 링크(`license_url`)를 늘
    보인다. 공공누리가 아니다(공공누리 표시를 붙이지 않는다). `truncated`면 Map이 8,000자(코드포인트)에서 잘랐다 —
    "위키백과에서 전체 읽기"만 문서 최신판(`source_url`)으로 보낸다.
    """

    source: Literal["wikipedia"]
    title: str = Field(min_length=1, max_length=300)
    # 길이는 유니코드 코드포인트(Python `len`, Map과 같은 셈). 클라이언트 zod도 코드포인트로 센다.
    description: str = Field(min_length=1, max_length=8000)
    truncated: bool = False
    # 예: "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0"(Map 값 그대로)
    attribution: str = Field(min_length=1, max_length=400)
    source_url: str = Field(max_length=2048)  # https://ko.wikipedia.org/… 최신판 — "전체 읽기"
    revision_url: str = Field(max_length=2048)  # 보여 주는 판 영구 링크(`?oldid=`) — 출처 링크
    license_kind: TextLicenseKind
    license_label: str = Field(max_length=100)  # "CC BY-SA 4.0"
    license_url: str = Field(max_length=200)  # creativecommons.org 라이선스 원문


FeeAudience = Literal["adult", "youth", "child"]
AccessibilityGroup = Literal["physical", "visual", "hearing", "infant_family"]


class VisitFee(BaseModel):
    """구조화 요금 1건(원천이 숫자로 줄 때만). 0원은 무료."""

    audience: FeeAudience
    amount_krw: int = Field(ge=0, le=10_000_000)


class AccessibilityItem(BaseModel):
    """무장애 안내 1항목 — `label`은 시설 한글 이름, `text`는 원천 문장 그대로."""

    group: AccessibilityGroup
    facility: str = Field(max_length=64)
    label: str = Field(max_length=2000)
    text: str = Field(max_length=2000)


class BeachGuide(BaseModel):
    """해수욕장 안내 — Map `visitor_info.beach`(`BeachProfile`, 해양수산부 해수욕장정보 — Map ADR-129) 투영.

    문장은 원천 그대로의 평문이다(해석하지 않는다). 폭·총연장은 미터(원천 포털 명세 "해변폭(m)"·"해변총연장(m)")
    이고 0 이하·비정상 값은 서버가 뺀다. 관련 사이트는 해수욕장 홈페이지가 아니라 원천이 단 연결(지자체 관광 안내
    등)이고, 비상연락처는 대표 전화가 아니라 보건지소 등의 원문이다 — 화면은 그 이름 그대로 따로 보인다.
    """

    characteristics: str | None = Field(default=None, max_length=2000)  # 해변 특징 원문("모래" 등)
    width_m: float | None = Field(default=None, gt=0, le=100_000)
    length_m: float | None = Field(default=None, gt=0, le=100_000)
    related_site_name: str | None = Field(default=None, max_length=200)
    related_site_url: str | None = Field(default=None, max_length=2048)  # http(s)만(서버 검증)
    emergency_contact: str | None = Field(default=None, max_length=2000)


class VisitGuide(BaseModel):
    """이용 안내 — Map `visitor_info`(ADR-126)의 이용시간·휴무·주차·요금·무장애 투영.

    문장 필드는 원천 문장 그대로의 평문이다(줄바꿈 보존, 해석·요약 없음). 화면은 텍스트로만 그리고
    `출처: {attribution}`(+ 기준일)을 함께 보인다. 배지는 `accessibility`가 비지 않음으로만 판단한다(원문을
    해석하지 않는다). 반려동물 동반 여부는 원문 한 줄 `pet_note`뿐이다 — Map이 TourAPI 반려동물 상세
    (`detailPetTour2`)를 받지 않는다(Map ADR-126 개정 2026-11-30, 소유자 결정).
    """

    provider: IntroductionProvider
    attribution: str = Field(max_length=100)
    reference_date: Date | None = None
    # 이용시간과 휴무가 이 장소 전체의 것인가. 휴양림에 붙은 야영장 자료처럼 일부만의 것이면 False이고, 작은 카드와 여행 목록은 쓰지 않는다.
    hours_apply: bool = True
    usage_hours: str | None = Field(default=None, max_length=2000)
    rest_days: str | None = Field(default=None, max_length=2000)
    parking: str | None = Field(default=None, max_length=2000)
    parking_fee: str | None = Field(default=None, max_length=2000)
    fees: list[VisitFee] = Field(default_factory=list, max_length=3)
    fee_text: str | None = Field(default=None, max_length=2000)
    discount: str | None = Field(default=None, max_length=2000)
    reservation: str | None = Field(default=None, max_length=2000)
    inquiry: str | None = Field(default=None, max_length=2000)
    transport: str | None = Field(default=None, max_length=2000)
    facilities: str | None = Field(default=None, max_length=2000)
    capacity: str | None = Field(default=None, max_length=2000)
    accommodation_available: bool | None = None
    pet_note: str | None = Field(default=None, max_length=2000)
    accessibility: list[AccessibilityItem] = Field(default_factory=list, max_length=40)
    # 해수욕장 안내(`provider == "mof_beach"`일 때만, ADR-085). 보여 줄 값이 없으면 null이다.
    beach: BeachGuide | None = None


OperatingStatus = Literal["operating", "temporarily_closed"]
"""장소 영업 상태 — 원천이 명시할 때만(고캠핑 `facility_info.manage_status` "운영"·"휴장", Map ADR-130 결정 10)."""


# ── kor-travel-transport 조회 키 (Map `FeatureDetailResponse.transport_ref`, Map ADR-135 §3) ──────────
# 공항·기차역·지하철역·여객선터미널 place에만 있다. PinVi 서버가 이 키로 transport service export를 직접 부른다
# (ADR-086). 값은 Map 응답 그대로(transport 원래 형식 — 역 키는 `|` 유지)이고 `timetable_supported`만 PinVi가 더한다.
_TransportText = Annotated[str, Field(min_length=1, max_length=400)]


class AirportTransportRef(BaseModel):
    kind: Literal["airport"] = "airport"
    #: IATA — 출도착·주차 조회 키. Map 계약 그대로 `[A-Z0-9]{3}`(숫자가 든 코드도 키로는 싣는다). 부르는 경로와
    #: transport는 영문 3자(`^[A-Za-z]{3}$`)만 받으므로 `apply_transport_availability`가 그 밖이면 플래그를 false로 둔다.
    iata_code: str = Field(pattern=r"^[A-Z0-9]{3}$")
    icao_code: str | None = Field(default=None, pattern=r"^[A-Z0-9]{4}$")


class RailStationLineRef(BaseModel):
    """역 묶음의 노선 1개(transport 철도역 export 한 행)."""

    identity_key: _TransportText
    source: _TransportText
    operator_name: _TransportText | None = None
    line_name: _TransportText | None = None
    station_number: _TransportText | None = None
    operator_code: _TransportText | None = None
    line_code: _TransportText | None = None
    station_code: _TransportText | None = None
    #: PinVi 계산 — 이 노선을 시간표로 부를 수 있는가. 일반철도·KTX(`kric_general_portal`)는 transport에 역 하나의
    #: 시간표 원천이 없어 늘 false다. 화면은 false인 노선의 시간표 칸을 그리지 않는다.
    timetable_supported: bool = False


class RailStationTransportRef(BaseModel):
    kind: Literal["rail_station"] = "rail_station"
    anchor_identity_key: _TransportText
    lines: list[RailStationLineRef] = Field(min_length=1, max_length=256)


class FerryPortTransportRef(BaseModel):
    kind: Literal["ferry_port"] = "ferry_port"
    port_key: _TransportText
    source: _TransportText
    port_id: _TransportText


class RestAreaTransportRef(BaseModel):
    """고속도로 휴게소(06040101) — Map 휴게소 상태 id(Map #1604, ADR-136). 아직 vendored 계약 밖이라 선택으로 받는다
    (#844와 같은 방식 — Map #1604 머지 뒤 재vendor). `state_feature_id`로 `/transport/rest-areas/{id}`를 바로 부른다."""

    kind: Literal["rest_area"] = "rest_area"
    natural_key: _TransportText
    #: Map 휴게소 상태 id(`f_global_p_…`). PinVi 경로 `/transport/rest-areas/{feature_id}`의 패턴과 같다.
    state_feature_id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_\-]+$")
    std_rest_code: str | None = Field(default=None, pattern=r"^[0-9]{6}$")


class FuelStationTransportRef(BaseModel):
    """주유소(06020000) — Map 주유소 상태 id(Map #1639, Map 3799e0d2 재vendor로 계약 시험이 고정). `state_feature_id`로 `/transport/fuel-stations/{id}`를 바로 부른다 — 검색·PG
    장소 카드로 연 주유소도 교통 레이어 마커 시트와 같은 유가 칸을 본다. PG place `feature_id`(UUID)와 다른 이름공간이다."""

    kind: Literal["fuel_station"] = "fuel_station"
    #: OpiNet `uni_id` — transport 직결 상세(가격 비교·30일 추이, ADR-086)의 키. 카드 플래그에는 쓰지 않는다
    #: (`/fuel-stations/{id}` 응답의 `fuel_insights_available`이 정한다).
    natural_key: _TransportText
    #: Map 주유소 상태 id(`f_global_p_…`). PinVi 경로 `/transport/fuel-stations/{feature_id}`의 패턴과 같다.
    state_feature_id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_\-]+$")


TransportRef = Annotated[
    AirportTransportRef
    | RailStationTransportRef
    | FerryPortTransportRef
    | RestAreaTransportRef
    | FuelStationTransportRef,
    Field(discriminator="kind"),
]


class PlaceHoursSummary(BaseModel):
    """공개 Map 시간표의 조회 시점 투영. 시각은 장소 현지 기준이다."""

    as_of: str
    as_of_ms: int
    status: Literal["open", "closed", "unknown"]
    text: str
    carry_until: str | None
    week: list[str]
    exceptions: list[str]
    source_text: list[str]


class ParkingInfo(BaseModel):
    capacity: int | None = Field(None, ge=0)
    classification: str | None = None
    fee: str | None = None


class PlaceDetailCard(DetailCardBase):
    parking_lot: ParkingInfo | None = Field(default=None, exclude_if=lambda value: value is None)
    facility_type: Literal["service_area", "rest_area"] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    shelter: ShelterInfo | None = Field(default=None, exclude_if=lambda value: value is None)
    videos: list[PlaceVideo] = Field(default_factory=list)
    heritage_record: bool = False
    kind: Literal["place"] = "place"
    phone: str | None = None
    business_hours: str | None = None
    hours_summary: PlaceHoursSummary | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    # 원천(고캠핑)이 밝힌 영업 상태(ADR-085). `temporarily_closed`면 화면이 "현재 휴장" 배지를 붙인다. 모르면 null.
    operating_status: OperatingStatus | None = None
    # 그 상태의 기준일 — Map이 이 feature를 기록한 날(KST, Map `updated_at`). 배지 곁에 "… 기준"으로 보인다.
    operating_status_as_of: Date | None = None
    # 출처 소개(소개문·원본 이미지·출처/공공누리 표시). 보여 줄 값이 없으면 null이다.
    introduction: SourceIntroduction | None = None
    # 이용 안내(이용시간·휴무·주차·요금·무장애·반려동물 동반 여부 한 줄). 보여 줄 값이 없으면 null이다.
    visit_guide: VisitGuide | None = None
    # 숲·산 장소와 같은 곳의 다른 자료가 준 이용 안내(ADR-088). `visit_guide`에 없는 항목만 있고 출처가 저마다 다르다.
    more_visit_guides: list[VisitGuide] = Field(
        default_factory=list, max_length=3, exclude_if=lambda value: not value
    )
    # 보조 소개(위키백과, ADR-082). `pinvi_wikipedia_enabled`가 꺼졌거나 보일 것이 없으면 빈 목록이다.
    # 표시 규칙: `introduction.overview`(원천 소개문)가 있으면 그것이 소개이고 이것은 별도 "위키백과" 칸,
    # 없으면 이것을 소개 자리에 보인다.
    introduction_supplements: list[IntroductionSupplement] = Field(
        default_factory=list, max_length=1
    )
    # kor-travel-transport 조회 키(공항·역·항구 place만, 그 밖은 null). 모르는 kind·어긋난 값은 null이다.
    transport_ref: TransportRef | None = None
    # ADR-086 — 서버가 정한 "원천 직결 상세를 부를 수 있는가"(transport 설정 + 쓸 키가 있음). 웹은 false면 그 칸을
    # 그리지도 요청하지도 않는다(꺼진 배포의 첫 화면은 예전 카드 그대로). 주유소 `fuel_insights_available`과 같은 뜻.
    airport_insights_available: bool = False
    station_timetable_available: bool = False
    # 여객선터미널 — 위와 같은 조건에 `transport_ref.kind="ferry_port"`가 있으면 true.
    ferry_timetable_available: bool = False
    # 고속도로 휴게소(Map `06040101`) — Transport 상태 표면(`PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED` + service token)을 부를
    # 수 있고 `transport_ref.kind="rest_area"`가 있으면 true. 웹은 그때만 `/transport/rest-areas/{state_feature_id}`로 방향별
    # 유가·먹거리·편의시설을 부른다(소유자 결정 2026-12-02). 키가 없으면 false — 기본 카드만 보인다.
    rest_area_insights_available: bool = False
    # 주유소(Map `06020000`) — 휴게소와 같은 조건(Transport 상태 표면을 부를 수 있음)에 `transport_ref.kind="fuel_station"`이
    # 있으면 true. 웹은 그때만 `/transport/fuel-stations/{state_feature_id}`로 교통 레이어 시트와 같은 유가 칸을 그린다.
    # 주유소 상세 응답의 `fuel_insights_available`(transport 직결 가격 비교·추이 가능)과는 다른 단계다 — 이 플래그는 "유가
    # 칸을 열 수 있나", 그 응답 플래그는 "그 칸 안에서 비교·추이를 부를 수 있나"다.
    fuel_station_insights_available: bool = False
    # 주유소 — 90일 넘게 유가 자료에 나오지 않았다. 화면은 "운영 여부 확인 필요"를 붙인다. 폐업으로 확인된 것은 아니다.
    operation_unconfirmed: bool = False


class EventDetailCard(DetailCardBase):
    kind: Literal["event"] = "event"
    start_date: str | None = None
    end_date: str | None = None
    venue: str | None = None
    # TourAPI 축제는 Map이 소개문·대표 이미지를 `visitor_info`로 준다(place와 같은 투영).
    introduction: SourceIntroduction | None = None
    visit_guide: VisitGuide | None = None


class NoticeDetailCard(DetailCardBase):
    kind: Literal["notice"] = "notice"
    body: str | None = None
    start_date: str | None = None
    end_date: str | None = None


class PriceItem(BaseModel):
    name: str
    price: str | None = None


class PriceDetailCard(DetailCardBase):
    kind: Literal["price"] = "price"
    unit: str | None = None
    items: list[PriceItem] = Field(default_factory=list)


class GenericDetailCard(DetailCardBase):
    """weather/route/area + 리치 arm이 없는 kind의 fallback(공통 필드만)."""

    kind: Literal["weather", "route", "area"]


FeatureDetailCard = Annotated[
    PlaceDetailCard | EventDetailCard | NoticeDetailCard | PriceDetailCard | GenericDetailCard,
    Field(discriminator="kind"),
]


class WeatherMetric(BaseModel):
    """`kor-travel-weather` 평탄 weather metric — `forecast_style` 태그로 카드 그룹핑(표현 계층)."""

    metric_key: str
    metric_name: str | None = None
    forecast_style: str  # nowcast / ultra_short / short / mid / observed / index / advisory
    timeline_bucket: str | None = None
    provider: str | None = None
    weather_domain: str | None = None
    valid_at: datetime | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    effective_at: datetime | None = None
    issued_at: datetime | None = None
    observed_at: datetime | None = None
    value_number: float | None = None
    value_text: str | None = None
    unit: str | None = None
    severity: str | None = None


class FeatureWeatherCard(BaseModel):
    """weather 응답 — `GET /features/{id}/weather` (`kor-travel-weather` 사실 투영, T-362/T-365).

    구 `kor_travel_map` 셰입을 그대로 유지한 채 소스만 이관했다(ADR-068) — 평탄
    `metrics` 목록 + `source_styles`를 주고, 프런트는 `forecast_style`별로 그룹핑해
    카드를 구성한다(provider 변환을 Pinvi가 직접 작성하지 않음).
    """

    feature_id: str = Field(min_length=1, max_length=200)
    asof: datetime | None = None
    latest_at: datetime | None = None
    is_stale: bool = False
    source_styles: list[str] = Field(default_factory=list)
    metrics: list[WeatherMetric] = Field(default_factory=list)
    # 특보 수집이 끊겼을 때만 있다. 이때 `metrics`에는 특보가 없다.
    alert_check: AlertCheck | None = Field(default=None, exclude_if=lambda value: value is None)


class FeatureWeatherFound(BaseModel):
    state: Literal["found"] = "found"
    card: FeatureWeatherCard


class FeatureWeatherNoData(BaseModel):
    state: Literal["no_data"] = "no_data"
    #: 이 날짜가 예보 범위 밖이라 비었을 때 받은 예보의 마지막 날짜(KST). 그 밖의 이유면 null(2026-11-17).
    forecast_until: Date | None = None


class FeatureWeatherRetired(BaseModel):
    state: Literal["retired"] = "retired"


class FeatureWeatherSuppressed(BaseModel):
    state: Literal["suppressed"] = "suppressed"


class FeatureWeatherMissing(BaseModel):
    state: Literal["missing"] = "missing"


class FeatureWeatherUnavailable(BaseModel):
    state: Literal["unavailable"] = "unavailable"


FeatureWeatherResolution = Annotated[
    FeatureWeatherFound
    | FeatureWeatherNoData
    | FeatureWeatherRetired
    | FeatureWeatherSuppressed
    | FeatureWeatherMissing
    | FeatureWeatherUnavailable,
    Field(discriminator="state"),
]


class FeatureCategory(BaseModel):
    """kor_travel_map 카테고리 카탈로그 1건 — 마커 범례 / 필터 칩 (`GET /features/categories`).

    kor_travel_map `CategorySummary` 투영. code(8자리) + label + 트리(parent/depth/path) + maki 아이콘.
    저빈도 데이터라 클라이언트 긴 TTL 캐시 권장.
    """

    code: str
    label: str
    parent_code: str | None = None
    depth: int = 0
    path: list[str] = Field(default_factory=list)
    maki_icon: str = "marker"
    is_active: bool = True
    sort_order: int = 0


class FeatureRequestCreate(BaseModel):
    """사용자 feature 제안 큐 적재 — 새 장소는 Map 범용 요청 큐로 제출한다."""

    type: FeatureRequestType = "new_place"
    kind: FeatureSuggestionKind = "place"
    title: str = Field(min_length=1, max_length=200)
    coord: Coord
    categories: list[FeatureRequestCategory] = Field(default_factory=list, max_length=10)
    note: str | None = Field(default=None, max_length=2000)
    # correction/closure(기존 feature 참조) 시 필수, new_place 시 금지.
    target_feature_id: str | None = Field(default=None, min_length=1, max_length=200)
    # ADR-054: 제안 출처 + 외부 opaque 참조(Kakao/Naver pick에서 온 경우). external_ref가 있으면
    # (provider, external_id)로 전역 dedup된다.
    source: Literal["user", "kakao", "naver"] = "user"
    external_ref: ExternalRef | None = None
    # 좌표의 출처(T-329). 기본은 지도에서 고른 지점이다 — 이 경로의 실사용 흐름이 그렇다.
    # `device`로 선언하면 사용자 자신의 위치를 보낸다는 뜻이고, 그때만 위치 동의를 요구한다.
    # (`source`는 provider 출처라 이름이 겹치지 않게 `coord_source`로 둔다.)
    coord_source: CoordSource = "map_pick"

    @model_validator(mode="after")
    def validate_target_feature_id(self) -> Self:
        if self.type in ("correction", "closure") and self.target_feature_id is None:
            raise ValueError("correction/closure 제안은 target_feature_id가 필요합니다.")
        if self.type == "new_place" and self.target_feature_id is not None:
            raise ValueError("new_place 제안은 target_feature_id를 가질 수 없습니다.")
        # 입력 유효 범위(lat ≤ 43)가 아니라 **서비스 범위**로 본다 — 제안은 우리가 서비스하는
        # 곳에만 만들 수 있다(ADR-064).
        if self.type == "new_place" and self.coord.lat > SERVICE_AREA_LAT_MAX:
            raise ValueError(f"new_place 제안 좌표의 lat은 {SERVICE_AREA_LAT_MAX} 이하여야 합니다.")
        if self.external_ref is not None:
            if self.type != "new_place":
                raise ValueError("외부 참조(external_ref) 제안은 new_place만 가능합니다.")
            if self.source != self.external_ref.provider:
                raise ValueError("source는 external_ref.provider와 일치해야 합니다.")
        return self


class FeatureRequestResponse(BaseModel):
    request_id: uuid.UUID
    status: FeatureRequestStatus = "pending"
    type: FeatureRequestType = "new_place"
    kind: FeatureKind
    title: str = Field(min_length=1, max_length=200)
    coord: Coord
    categories: list[FeatureRequestCategory] = Field(default_factory=list, max_length=10)
    note: str | None = None
    target_feature_id: str | None = None
    source: str = "user"
    external_ref: ExternalRef | None = None
    created_at: datetime
    resolved_at: datetime | None = None
