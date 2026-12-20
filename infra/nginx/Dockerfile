# nginx + GeoIP2 — 한국 전용 geofencing 선택 edge 계층 (ADR-018 / T-268).
#
# 선택(optional) 이미지다. 기본 배포(Cloudflare Tunnel 단일 진입)는 Cloudflare WAF + FastAPI
# fallback로 충분하므로 이 이미지를 빌드하지 않는다. Cloudflare를 우회할 수 있는 공개 nginx
# edge를 따로 둘 때만 빌드한다. 빌드 후 반드시 `nginx -t`로 모듈 로드/문법을 검증한다.
# T-510 §10 예외: GeoIP2 모듈과 nginx의 ABI가 같아야 하므로 둘 다 Debian stable에서 받는다.
FROM debian:trixie-slim@sha256:353279db7fe205451ab3aaf24621c31ce51c344b72fc8a1e9e8003dc03833747

# Debian nginx.conf가 modules-enabled를 읽는다. DB 마운트 전에 모듈 로드를 확인한다.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends nginx libnginx-mod-http-geoip2 ca-certificates; \
    rm -rf /var/lib/apt/lists/*; \
    rm -f /etc/nginx/sites-enabled/default; \
    mkdir -p /etc/nginx/GeoIP /etc/nginx/secrets; \
    nginx -T > /tmp/nginx.conf; \
    grep -q 'load_module .*ngx_http_geoip2_module.so' /tmp/nginx.conf; \
    rm /tmp/nginx.conf

EXPOSE 80
STOPSIGNAL SIGQUIT
CMD ["nginx", "-g", "daemon off;"]

# geo-kr.conf(map 정의)는 이미지에 포함. server 블록은 배포 환경별로 마운트/치환한다
# (infra/nginx/conf.d/geo-kr-server.example.conf 참고).
COPY conf.d/geo-kr.conf /etc/nginx/conf.d/geo-kr.conf

# GeoLite2-Country.mmdb와 geofence-proxy secret은 이미지에 넣지 않는다(라이선스 + 월 갱신 + 비밀).
# 런타임 볼륨으로 마운트한다:
#   -v /etc/pinvi/GeoIP:/etc/nginx/GeoIP:ro
#   -v /etc/pinvi/secrets/geofence-proxy.conf:/etc/nginx/secrets/geofence-proxy.conf:ro
# DB 갱신: scripts/update-geoip.sh (월 1회 cron).
