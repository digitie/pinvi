/**
 * 같은 웹 이미지를 공개 웹과 관리 웹으로 띄워 여는 화면을 확인한다. 표준 입력으로 받아 이미지에 파일을 더하지 않는다.
 *
 *   docker run --rm -i --network none --workdir /app --entrypoint node "$IMAGE" --input-type=module \
 *     < apps/web/scripts/check-web-surfaces.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

const adminOrigin = 'https://admin.example.test';

const start = (port, env, stdio = 'inherit') =>
  spawn(process.execPath, ['apps/web/server.js'], {
    stdio,
    env: { ...process.env, HOSTNAME: '127.0.0.1', PORT: String(port), ...env },
  });

async function check(port, env, expected) {
  const server = start(port, env);
  const get = (path) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual' });
  try {
    for (let tries = 0; !(await get('/api/health').catch(() => null)); tries += 1) {
      assert(tries < 60 && server.exitCode === null, '웹 서버가 뜨지 않습니다');
      await sleep(500);
    }
    await Promise.all(
      expected.map(async ([path, status, location]) => {
        const response = await get(path);
        const name = `${env.PINVI_WEB_SURFACE} ${path}`;
        assert.equal(response.status, status, name);
        if (location) assert.equal(response.headers.get('location'), location, name);
      }),
    );
  } finally {
    server.kill();
    await once(server, 'exit');
  }
}

/** 잘못된 설정이면 서버가 끝나고, 값은 로그에 남지 않는다. */
async function refuse(port, env) {
  const server = start(port, env, 'pipe');
  let output = '';
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8').on('data', (text) => (output += text));
  }
  const timer = setTimeout(() => server.kill('SIGKILL'), 30_000);
  const [code] = await once(server, 'close');
  clearTimeout(timer);
  assert(code !== null && code !== 0, '잘못된 설정으로 서버가 떴습니다');
  assert.match(output, /PINVI_/);
  assert(!output.includes('do-not-print'), '설정값이 로그에 남았습니다');
}

await check(3001, { PINVI_WEB_SURFACE: 'public', PINVI_ADMIN_WEB_ORIGIN: adminOrigin }, [
  ['/', 200],
  ['/login', 200],
  ['/favicon.ico', 200],
  ['/admin/users?q=1', 307, `${adminOrigin}/admin/users?q=1`],
  ['/%61dmin/users', 307],
  ['/api/auth/session', 404],
  ['/api/admin-proxy/admin/users', 404],
]);
await check(3002, { PINVI_WEB_SURFACE: 'admin' }, [
  ['/', 307, '/admin'],
  ['/api/health', 200],
  ['/admin/login', 200],
  ['/favicon.ico', 200],
  ['/maplibre/maplibre-gl-worker.mjs', 200],
  ['/login', 404],
  ['/trips', 404],
  ['/api/admin-proxy/admin/users', 401],
]);
await refuse(3003, { PINVI_WEB_SURFACE: 'other' });
await refuse(3004, { PINVI_WEB_SURFACE: 'public', PINVI_ADMIN_PROXY_SECRET: 'do-not-print' });
console.log('공개 웹과 관리 웹이 정해진 화면만 엽니다.');
