import path from 'node:path';

const DEFAULT_GRAFANA_URL = 'http://localhost:12205';

function envValue(name, fallback) {
  const value = process.env[name]?.trim();
  return value || fallback;
}

function grafanaOrigin() {
  try {
    return new URL(envValue('NEXT_PUBLIC_GRAFANA_URL', DEFAULT_GRAFANA_URL)).origin;
  } catch {
    return DEFAULT_GRAFANA_URL;
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // AGENTS.md는 저장소가 직접 관리한다. `next dev`가 규칙·업그레이드 블록을 써넣지 않게 한다.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // 웹 이미지에는 실행에 필요한 파일만 담는다(common container-base-images §6.4).
  output: 'standalone',
  // npm workspaces라 node_modules가 저장소 루트에도 있다. server.js는 standalone/apps/web 아래에 생긴다.
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  // next/image를 쓰지 않는다. 최적화 주소와 CPU별 sharp를 함께 뺀다.
  images: { unoptimized: true },
  // Manager가 이 이미지에서 관리자 비밀번호 저장소를 만들고 해시를 확인한다. 화면은 쓰지 않는 파일이라 따로 넣는다.
  outputFileTracingIncludes: {
    '/*': ['package.json', 'dist/admin-password.js', 'dist/admin-password-rotation.js'].map(
      (file) => `../../node_modules/@kor-travel/ui/${file}`,
    ),
  },
  outputFileTracingExcludes: {
    '*': ['**/node_modules/sharp/**/*', '**/node_modules/@img/**/*'],
  },
  webpack(config) {
    // vendored VWorld CJS는 require('maplibre-gl')를 사용한다. MapLibre 6은
    // root require export가 없으므로 공개 ESM subpath를 bundler에서 사용한다.
    config.resolve.alias['maplibre-gl$'] = 'maplibre-gl/dist/maplibre-gl.mjs';
    return config;
  },
  async redirects() {
    // 없앤 ETL 화면의 옛 주소. 실행 상세(`/admin/etl/runs/<id>`)는 그대로 열린다.
    return [{ source: '/admin/etl', destination: '/admin/ops', permanent: false }];
  },
  async headers() {
    return [
      {
        source: '/join/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/trips/:tripId',
        has: [{ type: 'query', key: 'invite' }],
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/admin/grafana',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `frame-src 'self' ${grafanaOrigin()}; frame-ancestors 'self';`,
          },
        ],
      },
    ];
  },
  // monorepo workspace 패키지 transpile
  transpilePackages: [
    '@pinvi/schemas',
    '@pinvi/api-client',
    '@pinvi/state',
    '@pinvi/design-tokens',
    '@pinvi/domain',
    '@pinvi/hooks',
    '@pinvi/i18n',
    'vworld-map-core',
    'vworld-map-web',
  ],
};

export default nextConfig;
