/**
 * 빌드한 웹 이미지에서 관리자 로그인이 되는지 확인한다. Manager처럼 이미지 안의 모듈로 저장소를 만들고, 그 저장소로 띄운
 * 서버에 로그인한다. 표준 입력으로 받아 이미지에 파일을 더하지 않는다.
 *
 *   docker run --rm -i --network none --workdir /app --entrypoint node "$IMAGE" --input-type=module \
 *     < apps/web/scripts/check-admin-image.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { hashAdminPassword } from '@kor-travel/ui/admin-password';
import { initializePasswordStore } from '@kor-travel/ui/admin-password-rotation';

// 이메일도 관리자 아이디로 쓸 수 있다.
const username = 'image-check@example.test';
const password = randomBytes(12).toString('hex');
const store = '/var/lib/kor-travel/pinvi-ui/password.sqlite';
const origin = 'http://127.0.0.1:3000';
initializePasswordStore(store, username);

const synced = [];
const api = createServer(async (request, response) => {
  const body = await json(request).catch(() => null);
  if (request.url === '/admin/internal/accounts') synced.push(body);
  response.writeHead(204).end();
}).listen(0, '127.0.0.1');
await once(api, 'listening');

const server = spawn(process.execPath, ['apps/web/server.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    HOSTNAME: '127.0.0.1',
    PORT: '3000',
    PINVI_API_INTERNAL_URL: `http://127.0.0.1:${api.address().port}`,
    PINVI_ADMIN_UI_USERNAME: username,
    PINVI_ADMIN_UI_PASSWORD_HASH: await hashAdminPassword(password),
    PINVI_ADMIN_UI_PASSWORD_DB: store,
    PINVI_ADMIN_UI_SESSION_SECRET: randomBytes(32).toString('hex'),
    PINVI_ADMIN_PROXY_SECRET: randomBytes(32).toString('hex'),
  },
});

const call = (path, { cookie = '', ...init } = {}) =>
  fetch(origin + path, {
    redirect: 'manual',
    ...init,
    headers: { origin, cookie, ...init.headers },
  });
const login = (value) =>
  call('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: value }),
  });

try {
  for (let tries = 0; !(await call('/').catch(() => null)); tries += 1) {
    assert(tries < 60 && server.exitCode === null, '웹 서버가 뜨지 않습니다');
    await sleep(500);
  }
  assert.equal((await login('wrong-' + password)).status, 401);
  const response = await login(password);
  assert.equal(response.status, 200);
  const cookie = response.headers.getSetCookie()[0].split(';', 1)[0];

  assert.equal((await (await call('/api/auth/session', { cookie })).json()).username, username);
  const { accounts } = await (await call('/api/auth/accounts', { cookie })).json();
  assert.deepEqual(
    accounts.map((account) => account.username),
    [username],
  );
  assert.equal(synced.at(-1)?.accounts[0].username, username);
  assert.equal((await call('/admin', { cookie })).status, 200);
  assert.match((await call('/admin')).headers.get('location') ?? '', /\/admin\/login/);
  console.log('이미지에서 저장소를 만들고 관리자로 로그인했습니다.');
} finally {
  server.kill();
  api.close();
}
