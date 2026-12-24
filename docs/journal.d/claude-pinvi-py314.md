## 2026-12-24 (claude) — Python 3.14 이전, 예약 알림 연결 재시도, 되돌리기 라벨 (#971)

- API와 ETL의 이미지, `requires-python`, ruff와 mypy 기준, CI를 Python 3.14 하나로 맞췄다. 잠금 파일의 패키지 버전은 바뀌지 않았다. 공용
  Dagster host는 3.12 그대로다.
- 3.14의 `fromisoformat`은 `24:00`을 다음 날 0시로 읽는다. 밖에서 받은 시각은 `app/core/time.py`의 `parse_iso_datetime`으로 읽어 3.12 때처럼
  거부한다.
- 3.14의 `Path.exists()`, `is_file()`, `is_dir()`, `is_symlink()`는 볼 권한이 없을 때도 False다. 백업 목록, 통계의 디스크 값, 활성화 기록을 읽는
  곳은 `FileNotFoundError`일 때만 없는 것으로 본다. 앱 코드에서 "없으면 지나간다"를 새로 쓸 때도 같다.
- 3.13부터 `ast.dump`는 빈 목록을 뺀다. 자동 파기 승인의 코드 해시가 Python만 바뀌어도 달라지므로 `show_empty=True`로 3.12와 같은 값을 낸다.
- OpenAPI의 422 기본 문구가 "Unprocessable Content"로 바뀌어 스냅샷을 다시 만들었다.
- 예약 알림 planner는 API에 연결하지 못했을 때만 op 안에서 다시 시도한다. 공용 `retry_in_op`은 coroutine을 기다리지 않으므로 asset을 동기 함수로 두고
  안에서 `asyncio.run`을 부른다.
- 되돌릴 커밋을 `5ace05dd`로 바꿨다. 이전 이미지 시험은 이전 커밋의 Dockerfile에 적힌 Python(3.12)으로 돈다. `5ace05dd`와 DB 구조가 같아 그 시험의
  제외 목록과 옛 관리자 역할 시나리오를 걷었다.
- `poi_region_backfill`은 휴지통에 있는 여행의 장소를 묻지 않는다. 홈의 "다녀온 지역"이 세지 않는 여행이다. 되살린 뒤 다시 실행하면 채운다.
- 한 번에 배포할 Map #1731(`da765bdf`)의 관리자 명세로 고정값과 M05 지문을 맞췄다. 설명 한 문장만 다르다.
- 다음: Map과 PinVi를 함께 배포한다. 병합 직전에 라벨이 운영 중인 커밋과 같은지 다시 본다. 라벨을 잊은 것은 CI가 알 수 없어, Manager가 이미지를 바꾸기 전에 견주게 하는 일을
  `T-ROLLBACK-LABEL`에 남겼다.
