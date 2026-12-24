# API·ETL은 표준 Dockerfile 명령만 사용하므로 BuildKit 내장 frontend로 빌드한다.
# 불필요한 외부 labs frontend 실행을 피하며 builder 버전은 실제 빌드 증거에 기록한다.

# `uv.lock`을 설치 목록으로 푸는 데만 쓴다(아래 의존성 단계). 런타임 이미지에는
# 남기지 않는다 — 설치는 여전히 pip가 system python에 한다(apps/etl과 같은 형태).
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv

FROM python:3.14-slim-trixie@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0 AS base

ARG PINVI_BUILD_ENVIRONMENT=development
ARG PINVI_SOURCE_REVISION=development

COPY scripts/validate-image-provenance.sh /tmp/validate-image-provenance.sh
RUN /bin/sh /tmp/validate-image-provenance.sh "$PINVI_BUILD_ENVIRONMENT" "$PINVI_SOURCE_REVISION" \
    && rm /tmp/validate-image-provenance.sh

# 이 커밋의 API와 ETL은 이 이미지의 migration을 모두 적용한 DB에서 그대로 돈다. Manager는 이 커밋의 이미지로만 되돌린다.
# 재구축이 이 파일로 이미지를 만들므로 값을 글자 그대로 적는다(빌드 인자를 쓰지 않는다).
# 바꿀 때는 `scripts/check-previous-image-schema.sh`를 다시 통과한다. 되돌릴 수 없는 릴리스에서는 라벨을 뺀다.
LABEL io.kor-travel-pinvi.rollback-revision="ff7e17b287a4cb5313e939e1a7b8439885b07035"

LABEL org.opencontainers.image.revision="${PINVI_SOURCE_REVISION}" \
      io.pinvi.build.environment="${PINVI_BUILD_ENVIRONMENT}"

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    PINVI_SOURCE_REVISION=${PINVI_SOURCE_REVISION} \
    PINVI_API_WORKERS=1 \
    PROMETHEUS_MULTIPROC_DIR=/dev/shm/pinvi-prometheus

# PostgreSQL client는 공용 PG 서버와 같은 major(18)여야 한다 — 낮은 major의 pg_dump는 높은 서버를 덤프하지
# 않고("server version mismatch"), 높은 major의 pg_restore는 낮은 서버가 모르는 SET을 쓴다(T-382). Debian
# 기본 `postgresql-client`는 배포판 major(trixie=17)라 PGDG에서 major를 명시해 받는다.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && install -d /usr/share/postgresql-common/pgdg \
    && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    && . /etc/os-release \
    && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
        git \
        libpq5 \
        postgresql-client-18 \
    && rm -rf /var/lib/apt/lists/*

# Prometheus multiprocess 파일은 컨테이너 /dev/shm(tmpfs)에 둔다. 디스크(overlayfs→ext4) 위 mmap에 쓰면 mtime
# 갱신이 ext4 journal(jbd2)을 간헐적으로 기다려 event loop를 세운다 — 2026-12-12 n150: API 주 thread가 시간의 약 0.2%를
# D 상태(file_update_time → jbd2_journal_get_write_access)로 보냈고, 그 쓰기는 pool checkout histogram observe였다.
# tmpfs에는 journal이 없다. 디렉터리는 진입점이 만들고(/dev/shm은 실행 때 mount되어 build 때 만들 수 없다), 진입점을
# 거치지 않은 실행은 app import가 만든다(app/core/prometheus_dir.py, 못 만들면 임시 디렉터리로).
WORKDIR /app

# 의존성 캐시 layer
# Hatch의 wheel ``force-include``는 pyproject root(/app) 기준으로 canonical
# contract를 찾는다. 따라서 editable 설치 이전부터 정확한 source-relative 위치에
# 둔다. 이후 runtime package destination으로도 한 번만 복사한다.
COPY contracts/kor-travel-map-service-provenance-v1.json /contracts/kor-travel-map-service-provenance-v1.json
COPY contracts/kor-travel-map-m05-pair-provenance-v1.json /contracts/kor-travel-map-m05-pair-provenance-v1.json
COPY contracts/pinvi-m05-activation-receipt-trust-v1.json /contracts/pinvi-m05-activation-receipt-trust-v1.json
COPY contracts/pinvi-m05-reviewer-roster-v1.json /contracts/pinvi-m05-reviewer-roster-v1.json
#
# **의존성은 `uv.lock`에서만 온다.** 종전 `pip install -e .`는 pyproject 하한만 보고
# 빌드 시점 PyPI 최신을 받았다 — 같은 커밋도 언제 빌드하느냐에 따라 다른 이미지가 됐다.
# - `uv export --locked`: pyproject와 lock이 어긋나면 **빌드가 실패한다**.
# - `pip install --no-deps -r`: export가 전이 의존성까지 `==`로 전부 담으므로 pip가 따로
#   해석할 것이 없다. `--no-deps`가 목록 밖 패키지 유입을 막는다.
# - pip 자신은 `==`로, 소스 빌드(git 의존성 kor-travel-common과 아래 `-e .`)의 build 환경은
#   `build-constraints.txt`로 고정한다(`--build-constraint`는 pip 25.3+라 pip 고정이 먼저다).
# - 프로젝트 자신은 앱 소스를 복사한 뒤 `--no-deps -e .`로 얹고, 거기서 `pip check`한다.
COPY --from=uv /uv /usr/local/bin/uv
COPY apps/api/pyproject.toml ./pyproject.toml
COPY apps/api/uv.lock ./uv.lock
COPY apps/api/build-constraints.txt /tmp/build-constraints.txt
RUN uv --no-cache export --locked --no-dev --no-emit-project --no-hashes \
        --format requirements-txt --output-file /tmp/requirements.lock.txt \
    && rm /usr/local/bin/uv \
    && pip install pip==26.3.1 --constraint /tmp/build-constraints.txt \
    && pip install --no-deps --build-constraint /tmp/build-constraints.txt -r /tmp/requirements.lock.txt \
    && rm /tmp/requirements.lock.txt

# 앱 코드
COPY apps/api/app ./app
COPY apps/api/alembic ./alembic
COPY apps/api/alembic.ini ./alembic.ini
COPY contracts/kor-travel-map-service-provenance-v1.json ./app/_contract_data/kor-travel-map-service-provenance-v1.json
COPY contracts/kor-travel-map-m05-pair-provenance-v1.json ./app/_contract_data/kor-travel-map-m05-pair-provenance-v1.json
COPY contracts/pinvi-m05-activation-receipt-trust-v1.json ./app/_contract_data/pinvi-m05-activation-receipt-trust-v1.json
COPY contracts/pinvi-m05-reviewer-roster-v1.json ./app/_contract_data/pinvi-m05-reviewer-roster-v1.json
COPY scripts/backup-db.sh ./scripts/backup-db.sh
COPY scripts/trusted-backup-entrypoint.py ./scripts/trusted-backup-entrypoint.py
COPY scripts/restore-db.sh ./scripts/restore-db.sh
COPY scripts/restore-hotswap.sh ./scripts/restore-hotswap.sh
COPY scripts/m05_hotswap_forensics.py ./scripts/m05_hotswap_forensics.py
COPY scripts/m05_hotswap_topology.sql ./scripts/m05_hotswap_topology.sql
COPY apps/api/docker-entrypoint.sh /usr/local/bin/pinvi-api-entrypoint

# 의존성 cache layer에는 app source가 없으므로 project는 source copy 뒤에 설치해
# console script가 작업 디렉터리에 의존하지 않게 한다. force-include source는 editable
# build가 끝난 뒤 runtime image에 남길 이유가 없다.
RUN pip install --no-deps --build-constraint /tmp/build-constraints.txt -e . \
    && pip check \
    && rm -rf /contracts /tmp/build-constraints.txt

EXPOSE 8000

# curl exec 형식(셸 없음, H1). 세 URL을 한 curl 프로세스로 차례로 묻고 `--fail-early`로 첫 실패에서
# 그 exit code로 끝낸다 — 종전 `curl -fsS a && curl -fsS b && curl -fsS c || exit 1`(셸 + curl 셋)과
# 같은 판정이다. URL마다 `--output /dev/null`이 하나씩 짝지어진다(빠지면 그 본문이 stdout으로 샌다).
# 판정은 엄격하다 — 2xx만 성공, redirect는 실패(exit 47), 본문 1 MiB 상한, 전송마다 4초, 프록시 env
# (1 MiB 상한은 curl ≥ 8.4이거나 응답에 Content-Length가 있을 때만 걸린다 — Debian bookworm curl 7.88은 chunked 본문에 --max-filesize를 적용하지 않아 그때 상한은 --max-time뿐이다(H1 리뷰).)
# 무시. 전체 시간은 Docker `--timeout`이 묶는다. exec 형식은 env를 펼치지 않으므로 포트는 이 이미지의
# 기본 CMD 포트 8000이다. 운영 Manager compose는 자기 포트(`${PINVI_API_PORT:-12801}`)로 덮어쓴다.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["curl", "-q", "--silent", "--fail", "--fail-early", "--location", "--max-redirs", "0", "--max-time", "4", "--max-filesize", "1048576", "--noproxy", "*", "--output", "/dev/null", "--output", "/dev/null", "--output", "/dev/null", "http://127.0.0.1:8000/health", "http://127.0.0.1:8000/health/db", "http://127.0.0.1:8000/health/feature-reference-reconciliation"]

# Prometheus multiprocess 파일 정리는 진입점이 한다 — 배포가 command만 바꿔도 남는다
# (`apps/api/docker-entrypoint.sh`). command는 진입점이 `exec`로 실행한다.
ENTRYPOINT ["/bin/sh", "/usr/local/bin/pinvi-api-entrypoint"]
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers ${PINVI_API_WORKERS:-1}"]
