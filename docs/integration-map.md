# 여행 일정·저장 장소 연동 경로

장소 원본은 Map, 날씨는 Weather, 이동 정보는 Transport가 제공한다. 저장 여부와 일정 순서는 Pinvi가 결정한다.

| 경계 | 확인 위치 | 확인할 동작 |
|---|---|---|
| 소비 범위 | [kor-travel-common.lock.json](../kor-travel-common.lock.json) | 패키지 버전과 잠금 파일 경로를 대조한다. |
| API | [apps/api/app/main.py](../apps/api/app/main.py) | 잘못된 입력의 응답과 공개 필드, 관리자 권한을 확인한다. |
| 관리 화면 | [apps/web/app/(admin)/admin/layout.tsx](../apps/web/app/(admin)/admin/layout.tsx) | 세션 변경 후 이전 데이터가 남는지 확인한다. |
| 수집 | [apps/etl/pinvi/etl/definitions.py](../apps/etl/pinvi/etl/definitions.py) | 예약 상태와 실행 주체가 둘 이상 생기지 않는지 확인한다. |
| 검사 | [.github/workflows/common-adoption.yml](../.github/workflows/common-adoption.yml) | 공용 검사기의 고정 리비전과 이 저장소의 실제 검사 범위를 확인한다. |
