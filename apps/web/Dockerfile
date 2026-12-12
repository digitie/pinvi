# syntax=docker/dockerfile:1.7.1-labs@sha256:b99fecfe00268a8b556fad7d9c37ee25d716ae08a5d7320e6d51c4dd83246894
# 위 줄은 **반드시 첫 줄**이다. 파서 지시자는 주석·빈 줄·명령보다 뒤에 오면
# 조용히 평범한 주석이 되고, 그러면 `COPY --parents`(labs)가 unknown flag로
# 죽는다. `--parents`를 쓰는 이상 이 frontend는 load-bearing이므로, base image가
# 전부 digest로 고정된 저장소에서 여기만 떠 있는 태그로 두지 않는다 — 같은
# revision의 pinned rebuild가 Docker가 태그를 다시 밀었다는 이유로 달라진다.
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS deps
WORKDIR /repo

# workspace manifest 만 먼저 복사 — install 캐시 layer.
#
# 손으로 유지하는 목록을 두지 않는다. 종전에는 `apps/mobile/package.json`과
# `apps/mobile/vendor/vworld-map-rn-1.0.0.tgz`가 빠져 있었고, 그러면
# `npm install`이 lockfile 트리를 **조용히 버리고** 다시 푼다. 루트
# `package.json`의 `workspaces` glob과 이 목록이 갈라져도 아무도 알려주지
# 않는 이중 선언이었다. glob에서 직접 유도한다(`--parents`, 1.7-labs).
COPY package.json package-lock.json .npmrc ./
COPY --parents apps/*/package.json packages/*/package.json ./
# 이 glob이 **하나도** 매치하지 않으면 COPY는 조용히 넘어가지 않고 죽는다.
# vendored tarball을 레지스트리로 옮기거나 확장자를 `.tar.gz`로 바꾸면
# (`.dockerignore`가 `*.tar.gz`를 제외한다) 여기서 끊긴다.
COPY --parents apps/*/vendor/ ./

# `npm install`이 아니라 `npx --yes npm@12.0.1 ci`다. manifest와 lockfile이 어긋나면 조용히
# 다른 트리를 만드는 대신 **실패한다**. 위 누락이 바로 그렇게 숨었다.
RUN npx --yes npm@12.0.1 ci --no-audit --no-fund --engine-strict

# ─────────────────────────────────────────────
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS build
WORKDIR /repo
# 루트 `node_modules`만이 아니라 deps 스테이지의 트리를 통째로 가져온다.
# npm은 버전이 충돌하면 hoist 대신 **중첩**한다 — 과거에는 루트의
# `tailwindcss@3`(다른 workspace가 끌어온다)과 `apps/web`의
# `tailwindcss@4`가 갈라져 v4가 `apps/web/node_modules`에 있다. 루트만 복사하면 webpack이
# v3를 집어 `@import "tailwindcss"`가 `Can't resolve 'tailwindcss'`로 죽는다
# (2026-09-02 pinned rebuild 실패의 직접 원인).
#
# 어느 workspace가 중첩되는지 열거하지 않는다. 그 목록은 lockfile 해석 결과라
# 의존성 하나만 바뀌어도 달라지고, 열거하면 같은 방식으로 조용히 드리프트한다.
COPY --from=deps /repo ./
COPY . .
ARG NEXT_PUBLIC_PINVI_API_URL=http://localhost:12801
ARG NEXT_PUBLIC_GRAFANA_URL=http://localhost:12205
ARG NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH=/d/pinvi/overview?orgId=1&kiosk=tv
ARG NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=0
ARG NEXT_PUBLIC_VWORLD_API_KEY=
ENV NEXT_PUBLIC_PINVI_API_URL=${NEXT_PUBLIC_PINVI_API_URL}
ENV NEXT_PUBLIC_GRAFANA_URL=${NEXT_PUBLIC_GRAFANA_URL}
ENV NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH=${NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH}
ENV NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=${NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED}
ENV NEXT_PUBLIC_VWORLD_API_KEY=${NEXT_PUBLIC_VWORLD_API_KEY}
RUN npx --yes npm@12.0.1 --workspace apps/web run build \
    && mkdir -p /repo/apps/web/node_modules

# ─────────────────────────────────────────────
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS runtime
# HEALTHCHECK 전용 curl(H1). 종전 `node -e` probe는 점검마다 Node 인터프리터를 새로 띄워
# (x86 실측 29.5 ms CPU/회, curl 5.9 ms) 부하가 걸린 운영 호스트에서 probe 자신이 timeout을
# 내고 멀쩡한 컨테이너를 unhealthy로 만들었다. bookworm-slim에는 curl이 없다. apt-get을 RUN에
# 직접 쓰지 않고 정적 script로 부르는 이유는 공통 프론트엔드 guard다(script 머리말 참고).
COPY apps/web/docker/install-healthcheck-curl.sh /tmp/install-healthcheck-curl.sh
RUN sh /tmp/install-healthcheck-curl.sh && rm /tmp/install-healthcheck-curl.sh
RUN npm install --global npm@12.0.1
WORKDIR /app/apps/web

ARG PINVI_BUILD_ENVIRONMENT=development
ARG PINVI_SOURCE_REVISION=development
ARG NEXT_PUBLIC_PINVI_API_URL=http://localhost:12801
ARG NEXT_PUBLIC_GRAFANA_URL=http://localhost:12205
ARG NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH=/d/pinvi/overview?orgId=1&kiosk=tv
ARG NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=0
ARG NEXT_PUBLIC_VWORLD_API_KEY=
COPY scripts/validate-image-provenance.sh /tmp/validate-image-provenance.sh
RUN /bin/sh /tmp/validate-image-provenance.sh "$PINVI_BUILD_ENVIRONMENT" "$PINVI_SOURCE_REVISION" \
    && rm /tmp/validate-image-provenance.sh
LABEL org.opencontainers.image.revision="${PINVI_SOURCE_REVISION}" \
      io.pinvi.build.environment="${PINVI_BUILD_ENVIRONMENT}"
ENV NODE_ENV=production
ENV PORT=3000
ENV PINVI_SOURCE_REVISION=${PINVI_SOURCE_REVISION}
ENV NEXT_PUBLIC_PINVI_API_URL=${NEXT_PUBLIC_PINVI_API_URL}
ENV NEXT_PUBLIC_GRAFANA_URL=${NEXT_PUBLIC_GRAFANA_URL}
ENV NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH=${NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH}
ENV NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=${NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED}
ENV NEXT_PUBLIC_VWORLD_API_KEY=${NEXT_PUBLIC_VWORLD_API_KEY}

COPY --from=build /repo/apps/web/.next ./.next
COPY --from=build /repo/apps/web/public ./public
COPY --from=build /repo/apps/web/package.json ./package.json
COPY --from=build /repo/apps/web/next.config.mjs ./next.config.mjs
# Preserve Node's root/workspace lookup hierarchy without merging package versions.
# An empty workspace node_modules is created above for fully hoisted installs.
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages /app/packages
COPY --from=build /repo/apps/web/node_modules ./node_modules

# Next의 이미지/fetch·응답 캐시와 npx 캐시만 runtime 사용자에게 쓰기를 허용한다.
# 앱 루트·정적 파일·전체 node_modules는 기존 root 소유/읽기 권한을 유지한다.
ENV NPM_CONFIG_CACHE=/home/node/.npm
RUN mkdir -p .next/cache .next/server/app .next/server/pages .next/server/route-cache "$NPM_CONFIG_CACHE" \
    && chown -R node:node .next/cache .next/server/app .next/server/pages .next/server/route-cache "$NPM_CONFIG_CACHE"
USER node

EXPOSE 3000

# curl exec 형식(셸·인터프리터 없음, H1). 판정은 옛 probe와 같이 엄격하다 — 2xx만 성공,
# redirect는 따라가지 않고 실패(`--location --max-redirs 0` → 3xx는 exit 47; 맨 `-f`는 3xx를
# 통과시킨다), 본문 1 MiB 상한, 전체 4초, 프록시 env 무시, 출력 없음.
# (1 MiB 상한은 curl ≥ 8.4이거나 응답에 Content-Length가 있을 때만 걸린다 — Debian bookworm curl 7.88은 chunked 본문에 --max-filesize를 적용하지 않아 그때 상한은 --max-time뿐이다(H1 리뷰).)
#
# exec 형식은 env를 펼치지 않으므로 포트는 이 이미지의 기본 CMD(`next start -p 3000`)인 3000
# 하나다. 다른 포트로 띄우는 배포(운영 Manager compose는 `-p ${PINVI_WEB_PORT:-12805}`)는
# compose `healthcheck.test`로 같은 argv의 URL만 바꿔 덮어써야 한다.
# 배포 순서(H1 리뷰 P1): n150은 지금 compose healthcheck 없이 `-p 12805`로 띄운다 — 이 이미지만 먼저 올리면
# 이 HEALTHCHECK(3000)이 실패해 unhealthy다. 그래서 Manager #685(pinvi-web 전환형 healthcheck — curl 있으면 curl,
# 없으면 Node fetch, 둘 다 12805)를 **먼저** 적용한 뒤 이 이미지를 올린다. #685는 옛 이미지(curl 없음)에서도 healthy다.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["curl", "-q", "--silent", "--fail", "--location", "--max-redirs", "0", "--max-time", "4", "--max-filesize", "1048576", "--noproxy", "*", "--output", "/dev/null", "http://127.0.0.1:3000/"]

CMD ["npx", "next", "start", "-p", "3000"]
