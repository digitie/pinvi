"""지도 transport 레이어 응답 schema — Transport `/v1/service/transport/*` 투영 (ADR-076).

feature가 아니다. 항목의 ``feature_id``는 기존 `make_feature_id` 값이라 PinVi POI·feature 상세가 쓰는 Map
PG feature UUID와 **다른 이름공간**이다(ADR-076 D7) — POI 추가·`/features/{id}`로 흘려보내지 않는다.

항목 모델은 Transport 응답 해석에도 그대로 쓴다. **소비하는 필드만** 두고 나머지는 무시한다(``extra="ignore"``)
— Transport의 additive 변경에 깨지지 않게 하고, 필드 이름·필수성 드리프트는 계약 게이트
(`tests/unit/test_kor_travel_transport_state_contract.py`)가 기존 소비자 계약와 대조해 잡는다.
"""

from __future__ import annotations

import unicodedata
from datetime import date
from typing import Annotated, Any, Final, Literal, get_args

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictBool,
    ValidationError,
    ValidationInfo,
    ValidatorFunctionWrapHandler,
    WrapValidator,
    computed_field,
    field_validator,
    model_validator,
)

from app.schemas.feature import BBox

TransportLayer = Literal["fuel_station", "rest_area", "highway_incident", "airport"]
TRANSPORT_LAYERS: tuple[TransportLayer, ...] = (
    "fuel_station",
    "rest_area",
    "highway_incident",
    "airport",
)

#: 레이어를 읽을 수 없는 이유. 사용자 문구는 하나로 묶고 운영 진단에만 쓴다(ADR-076 D6). Transport의 원문
#: 오류 메시지는 넘기지 않는다 — 이 enum만 노출한다.
TransportUnavailableReason = Literal[
    "NOT_LOADED",
    "STORE_UNAVAILABLE",
    "UPSTREAM_UNAVAILABLE",
    "UPSTREAM_AUTH",
    "UPSTREAM_REJECTED",
    "UPSTREAM_CONTRACT",
]


class _Upstream(BaseModel):
    """Transport 응답 해석용 — 소비하지 않는 필드는 버린다."""

    model_config = ConfigDict(extra="ignore")


class TransportCoord(_Upstream):
    """WGS84 경위도(Transport `StateCoordinate`). Transport가 한국 주변 범위만 실어 보낸다."""

    lon: float = Field(ge=-180.0, le=180.0, allow_inf_nan=False)
    lat: float = Field(ge=-90.0, le=90.0, allow_inf_nan=False)


class TransportAddress(_Upstream):
    road: str | None = None
    jibun: str | None = None


class TransportFreshness(_Upstream):
    """데이터셋 세대 하나의 신선도(Transport `TransportFreshness`)."""

    source_collected_at: AwareDatetime | None
    loaded_at: AwareDatetime
    age_seconds: int
    max_age_seconds: int
    stale: bool


class FuelPrice(_Upstream):
    """주유소 유종 하나의 현재가. ``price``가 null이면 지금 판매하지 않는다."""

    product_key: str
    product_code: str
    product_name: str | None = None
    price: float | None
    collected_at: AwareDatetime
    provider_updated_at: AwareDatetime | None = None


class RestAreaFuelPrices(_Upstream):
    """휴게소 주유소 한 곳의 최신 유가(원/L).

    양방향 휴게소는 방향마다 주유소가 하나씩 있어 휴게소 하나에 이 행이 둘 이상 붙는다(Map ADR-136).
    `service_area_name`의 가운데 괄호("서울만남(부산)주유소", "마장복합(상)주유소")가 행선지다. 표시 이름 규칙은
    `packages/domain` `restAreaFuelStationLabel` 하나가 정본이다(API는 정규화만 하고 이름을 만들지 않는다).
    """

    gasoline_price: int | None = None
    diesel_price: int | None = None
    lpg_price: int | None = None
    oil_company: str | None = None
    observed_at: AwareDatetime
    #: 유가 원천의 주유소 이름(괄호 안이 행선지). 옛 응답·결측이면 null.
    service_area_name: str | None = None
    #: 원천 방향 표기("상행"·"하행"·행선지). 이름 괄호와 다를 수 있다 — 화면은 이름 괄호를 먼저 쓴다.
    direction: str | None = None


def _fuel_prices_as_list(value: Any) -> Any:
    """Transport `RestAreaOut.fuel_prices` 전환기 — 옛 단일 객체·null과 새 목록(Map #1604, ADR-136)을 모두 받는다.

    null → 빈 목록, 객체 → 한 행 목록, 목록 → 그대로. 그 밖의 값은 그대로 넘겨 목록 검증이 거부하게 한다(항목
    하나만 계약 위반으로 건너뛰고, 대량이면 레이어가 강등된다 — `transport_layers._items`).
    """
    if value is None:
        return []
    if isinstance(value, dict):
        return [value]
    return value


#: PinVi 안에서는 늘 목록이다. 입력 schema는 세 모양(목록·객체·null)을 다 받는다고 적는다 — transport 계약 게이트가
#: "Transport가 보낼 수 있는 타입 ⊆ PinVi가 받는 타입"을 옛·새 vendored 스냅샷 모두에서 통과하게.
RestAreaFuelPriceList = Annotated[
    list[RestAreaFuelPrices],
    BeforeValidator(
        _fuel_prices_as_list,
        json_schema_input_type=list[RestAreaFuelPrices] | RestAreaFuelPrices | None,
    ),
]


class _TransportItem(_Upstream):
    feature_id: str = Field(min_length=1, max_length=128)
    category: str
    marker_icon: str
    marker_color: str
    coord: TransportCoord | None
    distance_m: float | None = None


class FuelStationItem(_TransportItem):
    layer: Literal["fuel_station"] = "fuel_station"
    name: str
    address: TransportAddress
    #: 오피넷 상표 코드(SKE·GSC·HDO·SOL…). 클라이언트 로고 선택용 — 이름보다 우선한다.
    brand_code: str | None = None
    brand_name: str | None = None
    phone: str | None = None
    is_self: bool | None = None
    is_24h: bool | None = None
    has_carwash: bool | None = None
    has_cvs: bool | None = None
    has_maintenance: bool | None = None
    lpg_available: bool | None = None
    prices: list[FuelPrice]
    #: transport가 이 주유소(기준정보)를 원천에서 마지막으로 본 시각("기준정보 반영").
    source_last_seen_at: AwareDatetime | None = None
    #: 오피넷 주유소 ID(uni_id, Transport `natural_key`). 상세 시트가 transport 가격 비교·이력(ADR-086)을
    #: 이 키로 묻는다. Transport는 필수로 싣지만 옛 응답에 대비해 선택으로 받는다.
    natural_key: str | None = Field(default=None, max_length=64)


class RestAreaItem(_TransportItem):
    @computed_field  # type: ignore[prop-decorator]  # mypy는 property 위의 데코레이터를 지원하지 않는다.
    @property
    def facility_type(self) -> Literal["service_area"]:
        return "service_area"

    layer: Literal["rest_area"] = "rest_area"
    name: str
    address: TransportAddress
    route_name: str | None = None
    direction: str | None = None
    phone: str | None = None
    has_gas_station: bool | None = None
    has_lpg_station: bool | None = None
    has_ev_charger: bool | None = None
    #: 이 휴게소 주유소들의 최신 유가 — 방향마다 한 행. 연결이 없거나 적재 전이면 빈 목록.
    fuel_prices: RestAreaFuelPriceList = Field(default_factory=list)


class HighwayIncidentItem(_TransportItem):
    layer: Literal["highway_incident"] = "highway_incident"
    title: str
    message: str | None = None
    incident_type: str | None = None
    process_status: str | None = None
    #: 고속도로 노선 번호("0010").
    route_no: str | None = None
    route_name: str | None = None
    direction: str | None = None
    point_name: str | None = None
    congestion_length: float | None = None
    occurred_at: AwareDatetime | None = None


class AirportItem(_TransportItem):
    layer: Literal["airport"] = "airport"
    name: str
    name_english: str
    iata_code: str
    icao_code: str | None = None
    municipality: str | None = None
    address: TransportAddress


TransportItem = Annotated[
    FuelStationItem | RestAreaItem | HighwayIncidentItem | AirportItem,
    Field(discriminator="layer"),
]


class TransportLayerResult(BaseModel):
    """레이어 하나의 viewport 결과. 실패는 HTTP 오류가 아니라 ``status``로 강등한다."""

    layer: TransportLayer
    status: Literal["ok", "unavailable", "disabled"]
    reason: TransportUnavailableReason | None = None
    freshness: TransportFreshness | None = None
    #: 휴게소만 — 휴게소 유가 데이터셋의 신선도(적재 전이면 null).
    fuel_price_freshness: TransportFreshness | None = None
    truncated: bool = False
    items: list[TransportItem] = Field(default_factory=list)


class TransportMarkersInBoundsResponse(BaseModel):
    """`GET /transport/markers-in-bounds`."""

    bbox: BBox
    zoom: int
    layers: list[TransportLayerResult]


class TransportMarkersNearResponse(BaseModel):
    """`GET /transport/markers-near` — 기준 장소들에서 레이어별 반경 안의 항목(가까운 순)."""

    #: 레이어별 적용 반경(m). 반경은 서버 정책이다(주유소 10 km, 교통 돌발 20 km).
    radius_m: dict[TransportLayer, int]
    layers: list[TransportLayerResult]


class TransportLayerStatus(BaseModel):
    layer: TransportLayer
    available: bool
    reason: TransportUnavailableReason | None = None
    freshness: TransportFreshness | None = None


class TransportStatusResponse(BaseModel):
    """`GET /transport/status` — ``enabled=false``면 클라이언트는 레이어 컨트롤을 숨긴다."""

    enabled: bool
    layers: list[TransportLayerStatus] = Field(default_factory=list)


class RestAreaMenuItem(_Upstream):
    """휴게소 메뉴 하나(한국도로공사 0502 — Transport `RestAreaMenuItemState`)."""

    name: str
    price: int | None = None
    tags: list[Literal["best", "premium", "recommended"]] = Field(default_factory=list)
    season: Literal["all_year", "summer", "winter"] | None = None


class MenuRecommendation(_Upstream):
    name: str
    matched: StrictBool


class RestAreaFood(_Upstream):
    """휴게소 먹거리 요약(Transport `RestAreaFoodState`, Map ADR-127). 추천명과 도로공사 메뉴 태그는 별개다.

    주유소 상세에서는 같은 방향 휴게소(400 m 안, 기존 규칙의 신뢰도 0.8 이상 짝)의 값이고
    ``paired_distance_m``이 채워진다.
    """

    rest_area_name: str
    std_rest_code: str
    route_name: str | None = None
    menu_count: int = Field(ge=0)
    price_min: int | None = None
    price_median: int | None = None
    price_max: int | None = None
    menus: list[RestAreaMenuItem] = Field(default_factory=list)
    menu_recommendations: list[MenuRecommendation] = Field(default_factory=list, max_length=3)
    recommended_menus: list[str] = Field(
        default_factory=list,
        max_length=3,
        description="해당 방향의 판매 메뉴 중 추천 순서대로 최대 3개",
    )
    featured: list[RestAreaMenuItem] = Field(default_factory=list)
    seasonal: list[RestAreaMenuItem] = Field(default_factory=list)
    menu_updated_on: date | None = None
    source_collected_at: AwareDatetime
    attribution: str = "한국도로공사"
    paired_distance_m: float | None = None

    @model_validator(mode="before")
    @classmethod
    def _accept_legacy(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        rows = value.get("menu_recommendations")
        legacy = value.get("recommended_menus")
        if "menu_recommendations" not in value and isinstance(legacy, list):
            rows = [{"name": name, "matched": True} for name in legacy]
        return {**value, "menu_recommendations": rows, "recommended_menus": []}

    @field_validator("menu_recommendations", mode="before")
    @classmethod
    def _ranked(cls, value: object, info: ValidationInfo) -> list[MenuRecommendation]:
        menus = info.data.get("menus", [])
        if not menus or not isinstance(value, list) or not info.data.get("menu_count"):
            return []
        # menu_count에는 0원 매장 안내도 포함된다. 가격 미상은 판매 후보로 유지한다.
        listed: set[str] = set()
        available: dict[str, str] = {}
        for menu in menus:
            official = menu.name.strip()
            if not official:
                continue
            key = unicodedata.normalize("NFC", official)
            listed.add(key)
            if menu.price != 0:
                available[key] = official
        if not available:
            return []
        ranked: dict[str, MenuRecommendation] = {}
        for item in value:
            if isinstance(item, MenuRecommendation):
                item = item.model_dump()
            if not isinstance(item, dict) or item.keys() != {"name", "matched"}:
                continue
            name, matched = item["name"], item["matched"]
            if not isinstance(name, str) or not name.isprintable() or not isinstance(matched, bool):
                continue
            name = name.strip()
            key = unicodedata.normalize("NFC", name)
            if not key or key in ranked:
                continue
            if matched:
                if key not in available:
                    continue
                name = available[key]
            elif key in listed or len(name) > 200:
                continue
            ranked[key] = MenuRecommendation(name=name, matched=matched)
            if len(ranked) == 3:
                break
        return list(ranked.values())

    @field_validator("recommended_menus", mode="before")
    @classmethod
    def _current_recommendations(cls, value: object, info: ValidationInfo) -> list[str]:
        return [item.name for item in info.data.get("menu_recommendations", []) if item.matched]


class TransportDetailResponse(BaseModel):
    """`GET /transport/{dataset}/{feature_id}`."""

    item: TransportItem
    freshness: TransportFreshness
    fuel_price_freshness: TransportFreshness | None = None
    #: 휴게소·고속도로 주유소만 — 한국도로공사 메뉴 요약(없거나 읽지 못하면 null, Map ADR-127).
    food: RestAreaFood | None = None
    #: 주유소만 — 가격 비교·30일 이력(ADR-086, transport export 직접)을 쓸 수 있다(서버 설정 + `natural_key`).
    #: false면 웹은 예전 시트를 그리고 `/fuel-stations/opinet/…`을 부르지 않는다.
    fuel_insights_available: bool = False
    #: 주유소만 — 90일 넘게 유가 자료에 나오지 않았다. 화면은 "운영 여부 확인 필요"를 붙인다.
    operation_unconfirmed: bool = False


#: Transport `PriceHistoryBlock.reason` enum. 모르는 값은 `upstream_contract`로 접는다(원문 비노출).
#: cursor 만료는 이유가 아니라 HTTP 409 ``TRANSPORT_PRICE_HISTORY_CURSOR_EXPIRED``다(PinVi는 cursor를 보내지 않는다).
PriceHistoryUnavailableReason = Literal[
    "disabled",
    "not_configured",
    "upstream_not_found",
    "upstream_unsupported",
    "request_rejected",
    "upstream_no_collection",
    "upstream_timeout",
    "upstream_unavailable",
    "upstream_rejected",
    "upstream_contract",
]
PRICE_HISTORY_REASONS: tuple[str, ...] = get_args(PriceHistoryUnavailableReason)


class FuelPriceHistoryPoint(_Upstream):
    product_key: str
    product_name: str | None = None
    price: float | None
    observed_at: AwareDatetime


class FuelPriceHistoryResponse(BaseModel):
    """`GET /transport/fuel-stations/{feature_id}/price-history`.

    ``status=unavailable``은 오류가 아니다 — Transport가 추이를 지금 주지 못한다는 뜻이고 ``reason``이 이유다
    (`disabled`면 transport가 아직 추이를 내보내지 않는다).
    """

    feature_id: str
    status: Literal["available", "unavailable"]
    reason: PriceHistoryUnavailableReason | None = None
    truncated: bool = False
    items: list[FuelPriceHistoryPoint] = Field(default_factory=list)
    current_prices: list[FuelPrice] = Field(default_factory=list)
    freshness: TransportFreshness


# ── 주유소 가격 비교·이력 — kor-travel-transport service export 직접 (ADR-086) ──────────────────
# transport `FuelPriceDistributionExport`·`FuelPriceHistoryExportPage` 투영. 읽는 필드만 두고 나머지는 버린다.
# 조회 키는 오피넷 uni_id다. Fuel 공개 상세 링크에서만 public_station_key를 쓴다.

FuelProductCode = Literal["B027", "D047", "B034", "K015", "C004"]


class FuelGradeRule(_Upstream):
    grade: str
    label: str
    #: 이 백분위 미만이면 이 등급. null은 나머지 전부.
    percentile_below: float | None = None


class FuelPriceScopeSummary(_Upstream):
    #: ``sigungu`` · ``sido`` · ``nationwide``.
    scope: str
    label: str
    station_count: int
    minimum_price: float
    average_price: float
    maximum_price: float


class FuelHistogramBin(_Upstream):
    #: 구간 시작가(포함).
    start: float
    #: 구간 끝가(미포함, 마지막 구간은 최고가 포함).
    end: float
    count: int


class FuelPriceQuantile(_Upstream):
    percent: int
    price: float


class FuelSigunguDistribution(FuelPriceScopeSummary):
    #: 주유소 수가 ``minimum_sample`` 이상인가. false면 분포 그래프를 그리지 않는다.
    sufficient: bool
    bin_width: float
    histogram: list[FuelHistogramBin] = Field(default_factory=list)
    quantiles: list[FuelPriceQuantile] = Field(default_factory=list)


class FuelPriceComparison(FuelPriceScopeSummary):
    price: float
    #: 주유소 가격 - 범위 평균(원).
    difference: float
    #: 낮을수록 싸다(100 x (더 싼 곳 + 0.5 x 같은 가격 곳) / 전체).
    percentile: float
    #: 표본 부족이면 null(``sufficient=false``).
    grade: str | None = None
    grade_label: str | None = None
    sufficient: bool


class FuelProductGrade(FuelPriceComparison):
    product_code: str


class FuelStationPricePosition(_Upstream):
    price: float | None = None
    sells_product: bool
    products: list[str] = Field(default_factory=list)
    #: 고른 유종의 시군구·시도·전국 비교(링 게이지).
    comparisons: list[FuelPriceComparison] = Field(default_factory=list)
    #: 파는 유종마다 같은 시군구 안 위치·등급(유종 배지).
    product_grades: list[FuelProductGrade] = Field(default_factory=list)


class FuelPriceDistribution(_Upstream):
    #: 실제로 계산한 유종 코드(요청을 빼면 transport가 고른 기본 유종).
    product_code: str
    #: 계산에 쓴 공개 유가 통계 세대 시각. null이면 아직 공개 세대가 없다.
    generated_at: AwareDatetime | None = None
    update_pending: bool = False
    minimum_sample: int
    sido_name: str | None = None
    sigungu_name: str | None = None
    grade_rule: list[FuelGradeRule] = Field(default_factory=list)
    sigungu: FuelSigunguDistribution | None = None
    sido: FuelPriceScopeSummary | None = None
    nationwide: FuelPriceScopeSummary | None = None
    station: FuelStationPricePosition | None = None


class FuelStationSummary(_Upstream):
    name: str
    brand_code: str | None = None
    brand_name: str | None = None
    #: 오피넷 석유 거래상황 **전산보고** 주유소 표시. null은 원천 미확인(false와 다르다).
    is_electronic: bool | None = None
    #: 한국석유관리원 **품질인증** 프로그램 협약 표시. null은 원천 미확인.
    is_kpetro: bool | None = None


class FuelStationPriceDistributionResponse(BaseModel):
    """`GET /transport/fuel-stations/opinet/{station_id}/price-distribution`."""

    station_id: str
    station: FuelStationSummary
    public_station_key: str | None = Field(default=None, description="Fuel 공개 상세 링크 전용 키")
    #: 계산에 쓴 공개 세대가 24시간을 넘었다(transport ``meta.source_status=stale``).
    stale: bool
    distribution: FuelPriceDistribution


class FuelStationPricePoint(_Upstream):
    product_code: str
    observed_at: AwareDatetime
    #: null이면 그 관측에 가격이 없다(그리지 않는다).
    price: float | None


class FuelStationPriceTrendResponse(BaseModel):
    """`GET /transport/fuel-stations/opinet/{station_id}/price-history` — 최근 30일, 모든 유종, 최신순."""

    station_id: str
    #: 마지막 성공 수집이 오래됐다(transport ``meta.source_status=stale``).
    stale: bool
    #: 한 페이지(1000행)를 넘어 오래된 쪽이 잘렸다.
    truncated: bool
    items: list[FuelStationPricePoint] = Field(default_factory=list)


# ── 공항 상세·지하철역 시간표 — kor-travel-transport service export 직접 (ADR-086) ────────────────
# transport `AirportFlightsExport`·`AirportParkingExport`·`RailStationTimetableExport` 투영. 읽는 필드만 두고
# 나머지(주차장 내부 정수 id·`status_level`·`marker_at` 등)는 버린다. 키는 Map 상세 `transport_ref`의 IATA·역 키다.

ParkingComparison = Literal["busier", "usual", "quieter", "insufficient"]


class AirportFlight(_Upstream):
    """오늘 한 편(코드셰어 합침). 시각은 UTC aware — 화면이 한국 시각으로 보인다."""

    #: ``departure``·``arrival``. transport는 방향 미확인 편도 낸다(그 밖의 값) — 화면은 두 방향 목록에만 넣는다.
    direction: str
    flight_number: str
    codeshare_flight_numbers: list[str] = Field(default_factory=list)
    airline: str | None = None
    scheduled_at: AwareDatetime
    #: 변경 예정 시각. 없으면 null.
    estimated_at: AwareDatetime | None = None
    origin_airport: str
    destination_airport: str
    #: 제공기관 상태 문구 원문("출발"·"지연"·"결항" …). 해석하지 않는다.
    status: str | None = None
    line_type: str | None = None


class AirportFlightsResponse(BaseModel):
    """`GET /transport/airports/iata/{iata}/flights` — 오늘(한국) 출발·도착 전체, 예정 시각 순."""

    iata_code: str
    local_date: date
    #: 키 없는 시험 환경의 예시 목록(transport ``status=sample``). 운영에는 없다 — 화면은 "예시" 표시.
    sample: bool
    #: transport가 제공기관에서 목록을 받은 시각(캐시 적중이면 캐시 시각).
    collected_at: AwareDatetime | None = None
    items: list[AirportFlight] = Field(default_factory=list)


class AirportParkingTypical(_Upstream):
    """같은 요일·시(한국) 지난 28일 평소. ``occupancy_ratio``의 분모는 지금 총면이다."""

    sample_days: int
    occupancy_ratio: float


class AirportParkingLot(_Upstream):
    parking_lot_name: str
    terminal: str | None = None
    category: str | None = None
    available_spaces: int
    total_spaces: int
    occupied_spaces: int
    #: 점유율(%). 총면이 0이면 null.
    occupancy_ratio: float | None = None
    congestion_label: str | None = None
    observed_at: AwareDatetime
    #: 관측이 30분 이내인가. false면 화면이 "오래된 관측"을 붙인다.
    fresh: bool
    typical: AirportParkingTypical | None = None
    comparison: ParkingComparison


class AirportParkingTotals(_Upstream):
    """신선한(30분 이내) 주차장 합. 신선한 주차장이 없으면 값이 null이다."""

    lot_count: int
    available_spaces: int | None = None
    total_spaces: int | None = None
    occupancy_ratio: float | None = None
    observed_at: AwareDatetime | None = None


class AirportParkingTypicalNow(_Upstream):
    """공항 단위 "평소 대비". ``comparison=insufficient``면 ``label``이 null이다(비교 배지만 숨긴다)."""

    weekday: int
    hour: int
    history_days: int
    threshold_points: float
    lot_count: int
    occupancy_ratio: float | None = None
    typical_occupancy_ratio: float | None = None
    #: 현재 - 평소(%p).
    difference_points: float | None = None
    comparison: ParkingComparison
    #: "평소보다 붐빔" · "평소와 비슷" · "평소보다 여유"(transport 문구 그대로).
    label: str | None = None


class AirportParkingWeekdayRow(_Upstream):
    #: 0=월 … 6=일.
    weekday: int = Field(ge=0, le=6)
    weekday_name: str
    observations: int
    #: 0~23시 24칸 — **주차장 관측 하나당** 평균 여유 면(공항 합계 아님). 관측 없는 시는 null.
    average_available_spaces: list[float | None] = Field(min_length=24, max_length=24)


class AirportParkingWeekdayHour(_Upstream):
    history_days: int
    rows: list[AirportParkingWeekdayRow] = Field(default_factory=list)


class AirportParkingResponse(BaseModel):
    """`GET /transport/airports/iata/{iata}/parking` — 주차장별 현황·합계·평소 대비·요일·시간대 패턴."""

    iata_code: str
    airport_name: str
    #: 가장 늦은 관측이 30분을 넘었다(transport ``meta.source_status=stale``, 수집 지연).
    stale: bool
    totals: AirportParkingTotals
    #: 여유 면 오름차순(transport 순서).
    lots: list[AirportParkingLot] = Field(default_factory=list)
    typical_now: AirportParkingTypicalNow
    #: false면 요일·시간대 사전집계가 아직 없다 — 화면은 패턴 칸만 숨긴다.
    weekday_hour_available: bool
    weekday_hour: AirportParkingWeekdayHour | None = None


class AirportObserved(_Upstream):
    """기준 시각이 있는 값. 오래됐는지는 화면이 지금 시각으로 다시 센다."""

    #: 제공기관이 적은 시각. 없으면 받은 시각을 쓴다.
    observed_at: AwareDatetime | None
    collected_at: AwareDatetime | None
    is_stale: bool


class AirportCongestionSection(_Upstream):
    name: str
    label: str | None


class AirportCongestion(AirportObserved):
    #: 원활 · 보통 · 혼잡 · 매우 혼잡.
    overall_label: str | None
    sections: list[AirportCongestionSection]


class AirportProcessSection(_Upstream):
    name: str
    seconds: int | None


class AirportProcessTime(AirportObserved):
    #: false면 공항이 쉬는 시간이다.
    operating: bool | None
    #: 체크인부터 탑승까지. 탑승에서 출발까지는 들어 있지 않다.
    total_seconds: int | None
    sections: list[AirportProcessSection]


class AirportDepartureGate(AirportObserved):
    terminal: Literal["T1", "T2"]
    gate_id: str
    name: str
    wait_minutes: int | None
    #: 제공기관이 "60분 넘음"으로 주었다.
    wait_over_limit: bool
    operating_hours: str | None
    smart_pass_only: bool


class AirportDepartureResponse(_Upstream):
    """`GET /transport/airports/iata/{iata}/departure` — 국내선 다섯 공항의 혼잡도와 걸리는 시간, 인천공항 출국장 대기."""

    airport_code: str
    congestion: AirportCongestion | None
    process_time: AirportProcessTime | None
    departure_gates: list[AirportDepartureGate]


class AirportBus(_Upstream):
    provider_id: str
    name: str
    category: str | None
    boarding_location: str | None
    route: str | None
    #: 제공기관이 운행 중지라고 적었다. 오래된 안내일 수 있다.
    suspended: bool
    cash_fare: int | None
    card_fare: int | None
    first_time: str | None
    last_time: str | None
    #: 간격이나 중단 안내. 제공기관의 글 그대로다.
    interval: str | None
    contact: str | None


class AirportBusesResponse(_Upstream):
    """`GET /transport/airports/iata/{iata}/buses`."""

    airport_code: str
    provider: str
    collected_at: AwareDatetime
    items: list[AirportBus]


class RailDeparture(_Upstream):
    """시간표 한 행. 시각은 transport 원문(``HHMMSS`` 또는 ``HH:MM``)을 ``HH:MM``으로 맞춘 값이다."""

    train_number: str | None = None
    departure_time: str | None = None
    arrival_time: str | None = None
    origin_name: str | None = None
    destination_name: str | None = None


class RailDestinationGroup(_Upstream):
    """행선지(종착역) 하나의 열차들."""

    destination_name: str | None = None
    #: 도착 시각만 있는 종착 열차 묶음.
    arrival_only: bool
    first_time: str | None = None
    last_time: str | None = None
    #: 지금 이후 최대 3개(``next_departures_available=false``면 빈 목록).
    next_departures: list[RailDeparture] = Field(default_factory=list)
    departures: list[RailDeparture] = Field(default_factory=list)


RailTimetableStatus = Literal["stored", "not_collected", "unlinked", "day_unresolved"]


class RailStationTimetableResponse(BaseModel):
    """`GET /transport/rail-stations/timetable?identity_key=` — 도시철도 역(노선 하나) 오늘 예정 시간표.

    실시간 도착 정보가 아니다. 시간표가 없는 상태(``not_collected``·``unlinked``·``day_unresolved``)도 200이다.
    """

    identity_key: str
    station_name: str
    line_name: str | None = None
    service_date: date
    #: ``calendar``·``selected_period``·``calendar_unavailable``·``overnight_unresolved``(transport 원값).
    basis: str
    status: RailTimetableStatus
    #: 최근 수집 결과 ``stored``·``no_data``·``error``·``pending``. ``no_data``는 "제공기관이 시간표를 주지 않음".
    collection_status: str | None = None
    #: 저장본이 오래됐다. 기준은 transport가 정하고 PinVi는 이 값만 따른다.
    stale: bool
    collected_at: AwareDatetime | None = None
    source_name: str | None = None
    #: 다음 열차를 계산했다. 최근 수집이 실패했어도 저장본이 쓸 만하면 true다.
    next_departures_available: bool
    groups: list[RailDestinationGroup] = Field(default_factory=list)


def _web_url(value: Any) -> str | None:
    """화면이 그대로 여는 주소라 웹 주소만 받는다."""
    text = value.strip() if isinstance(value, str) else ""
    return text if text.startswith(("https://", "http://")) else None


WebUrl = Annotated[str | None, BeforeValidator(_web_url)]


class FerryDestination(_Upstream):
    #: 원천 이름의 밑줄("하조_창유")은 띄어쓰기로 바꾼다.
    port_name: Annotated[str, AfterValidator(lambda name: " ".join(name.replace("_", " ").split()))]
    #: 원천이 주지 않으면 null이다. 무료라는 뜻이 아니다.
    fare_krw: int | None


FerryForecastStatus = Literal["not_operating", "operating", "unknown"]
_FERRY_REASON_MAX: Final = 100


def _known_forecast(value: Any) -> Any:
    return value if value in get_args(FerryForecastStatus) else "unknown"


def _forecast_reason(value: Any) -> str | None:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text[:_FERRY_REASON_MAX] or None


def _or_none(value: Any, handler: ValidatorFunctionWrapHandler) -> Any:
    try:
        return handler(value)
    except ValidationError:
        return None


class FerryDeparture(_Upstream):
    departure_time: AwareDatetime
    vessel_name: str | None
    #: 이름순이다. 들르는 순서가 아니다.
    destinations: list[FerryDestination]
    #: 그날 운항예보가 말한 운항 여부. ``unknown``은 모른다는 뜻이고 정상 운항이 아니다. 옛 transport나 모르는 값도 ``unknown``이다.
    #: 덧붙은 정보라, 값이 이상해도 시간표까지 버리지 않는다.
    forecast_status: Annotated[FerryForecastStatus, BeforeValidator(_known_forecast)] = "unknown"
    #: 결항 사유 원문. ``not_operating``일 때만 있고, 원천이 주지 않으면 null이다.
    forecast_reason: Annotated[str | None, BeforeValidator(_forecast_reason)] = None
    #: 면허에 적힌 차량 적재 대수. 그날 남은 자리가 아니다. 0은 차량을 싣지 않는 배, null은 모르는 것이다.
    vehicle_capacity: Annotated[int | None, Field(ge=0), WrapValidator(_or_none)] = None
    #: 울릉도·독도 편의 예약 사이트.
    booking_url: WebUrl = None

    @model_validator(mode="after")
    def _reason_only_when_cancelled(self) -> FerryDeparture:
        if self.forecast_status != "not_operating":
            self.forecast_reason = None
        return self


class FerryNotice(_Upstream):
    title: str
    provider: str
    url: WebUrl
    #: 안내 페이지를 확인한 날.
    checked_on: date


class FerryTimetableResponse(_Upstream):
    """`GET /transport/ferry-ports/timetable?port_key=&date=` — 항구 하나의 하루 계획 출발편.

    결항은 그날 아침에 받은 운항예보로만 안다. 실시간이 아니다. 출발편이 없는 날(``no_departures``)과 아직 받지 못한 날(``not_collected``)도 200이다.
    """

    port_key: str
    service_date: date
    status: Literal["available", "no_departures", "not_collected"]
    collected_at: AwareDatetime | None
    #: 받은 지 오래됐다. 기준은 transport가 정한다.
    stale: bool
    source_name: str | None
    #: 그날의 운항예보를 받은 시각. 예보가 없거나 옛 transport면 null이다.
    forecast_collected_at: Annotated[AwareDatetime | None, WrapValidator(_or_none)] = None
    #: 이 항구의 편에 해당하는 공식 안내. 옛 transport면 비어 있다.
    notices: Annotated[list[FerryNotice] | None, WrapValidator(_or_none)] = None
    departures: list[FerryDeparture]


class FerryRouteStop(_Upstream):
    port_name: Annotated[str, AfterValidator(lambda name: " ".join(name.replace("_", " ").split()))]
    #: 갈 때와 올 때 서는가. 원천이 적지 않으면 null이다.
    stops_forward: bool | None
    stops_reverse: bool | None


class FerryMonthly(_Upstream):
    #: ``YYYYMM``.
    month: str = Field(pattern=r"^\d{6}$")
    planned_sailings: int | None
    operated_sailings: int | None
    #: null은 세지 않은 달이다. 취소가 없었다는 뜻이 아니다.
    weather_cancellations: int | None


class FerryService(_Upstream):
    name: str | None
    #: 들르는 순서대로다.
    stops: list[FerryRouteStop]


class FerryRoute(_Upstream):
    licensed_route_code: str
    licensed_route_name: str | None
    #: 최근 열두 달에 다닌 기록이 있으면 true. null은 모른다는 뜻이고 쉬는 항로가 아니다.
    recently_operated: bool | None
    monthly: list[FerryMonthly]
    services: list[FerryService]


class FerryFacility(_Upstream):
    provider_id: str
    reference_date: date | None
    name: str
    route_name: str
    facility_type: str | None
    facility_capacity: int | None
    ticket_office: str | None
    berth_type: str | None


class FerrySupplementTimes(_Upstream):
    routes: AwareDatetime | None
    route_monthly: AwareDatetime | None


class FerrySupplementResponse(_Upstream):
    """`GET /transport/ferry-ports/supplement?port_key=` — 항구에 들르는 항로의 순서, 월별 운항, 항구 시설.

    통계와 기준 자료다. 오늘 다니는지는 시간표로 본다.
    """

    port_key: str
    #: 항로가 부르는 이 항구의 이름과 견줄 이름.
    port_name: str
    routes: list[FerryRoute]
    facilities: list[FerryFacility]
    collected_at: FerrySupplementTimes


RailRouteStatus = Literal["stored", "not_collected", "no_data", "not_listed", "unlinked"]
RailNeighborStatus = Literal["known", "list_end", "branched", "sequence_gap", "unverified"]


class RailStationPlace(BaseModel):
    feature_id: str
    #: 지도를 이 역으로 옮길 자리. 좌표가 없는 장소면 null이다.
    coord: TransportCoord | None = None


class RailStationStop(BaseModel):
    station_name: str
    #: transport 철도역 키. 철도역 목록에 없는 역이면 null이다.
    identity_key: str | None = None
    #: 이 역의 Map 장소. 없거나 찾지 못했으면 null이고 화면은 이름만 보인다.
    place: RailStationPlace | None = None


class RailStationNeighbor(BaseModel):
    """노선 순번으로 바로 옆인 역. 확인된 이웃만 담는다 — ``known``은 한 곳, 노선이 실제로 갈라지는 ``branched``는 두 곳
    이상이고 나머지는 비어 있다."""

    status: RailNeighborStatus
    stops: list[RailStationStop] = Field(default_factory=list)


class RailStationRoute(BaseModel):
    route_code: str
    route_name: str | None = None
    #: 원천 순번이 하나 작은 역. 상행·하행이나 열차가 가는 쪽을 뜻하지 않는다.
    previous: RailStationNeighbor
    #: 원천 순번이 하나 큰 역.
    next: RailStationNeighbor


class RailStationAmenityItem(BaseModel):
    """시설 하나. 값은 원문 그대로이고 없으면 null이다."""

    #: 금융기관명·환승주차장명.
    facility_name: str | None = None
    kind: str | None = None
    #: 지상·지하와 층. 승강기류는 시작 쪽이고 ``end_*``가 끝 쪽이다.
    ground: str | None = None
    floor: str | None = None
    exit_number: str | None = None
    location: str | None = None
    end_ground: str | None = None
    end_floor: str | None = None
    end_location: str | None = None
    direction: str | None = None
    #: 화장실이 개찰구 안(``내부``)인지 밖(``외부``)인지.
    gate: str | None = None
    quantity: str | None = None
    capacity: str | None = None
    operating_hours: str | None = None
    fee: str | None = None
    phone_number: str | None = None
    #: 기준일의 운행 상태 원문.
    operation_status: str | None = None


class RailStationAmenity(BaseModel):
    code: str
    name: str
    #: ``no_data``는 자료에서 이 역을 찾지 못한 것이다. 시설이 없다는 뜻이 아니다.
    status: Literal["listed", "no_data", "not_collected"]
    items: list[RailStationAmenityItem] = Field(default_factory=list)
    #: 이 역 자료의 기준일 가운데 가장 이른 날.
    reference_date: date | None = None


class RailStationDetailResponse(BaseModel):
    """`GET /transport/rail-stations/detail?identity_key=` — 도시철도 역(노선 하나)의 앞뒤 역."""

    identity_key: str
    station_name: str
    #: ``stored``가 아니면 노선 순서가 없다(``routes=[]``). 이것도 200이다.
    status: RailRouteStatus
    #: 저장본이 14일을 넘었다.
    stale: bool
    collected_at: AwareDatetime | None = None
    source_name: str | None = None
    routes: list[RailStationRoute] = Field(default_factory=list)
    #: KRIC 편의시설 공개 파일의 시설 종류들. 아직 주지 않는 transport면 비어 있다.
    amenities: list[RailStationAmenity] = Field(default_factory=list)
