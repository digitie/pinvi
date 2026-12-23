/**
 * mocked suite의 웹 서버. 시험용 관리자 계정과 비어 있는 API를 준비하고 배포 이미지와 같은 파일로 웹을 띄운다.
 *   node e2e/mocked-server.mjs [host] [port]
 * API는 계정 목록과 로그인 기록만 받는다. 화면의 API 호출은 시험마다 route로 답한다.
 */
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { hashAdminPassword } from '@kor-travel/ui/admin-password';
import { initializePasswordStore } from '@kor-travel/ui/admin-password-rotation';

const directory = mkdtempSync(path.join(tmpdir(), 'pinvi-admin-'));
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
const store = path.join(directory, 'password.sqlite');
initializePasswordStore(store, 'admin');

const api = createServer((request, response) => {
  request.resume();
  response.writeHead(request.url?.startsWith('/admin/internal/') ? 204 : 404).end();
});
await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));

Object.assign(process.env, {
  PINVI_API_INTERNAL_URL: `http://127.0.0.1:${api.address().port}`,
  PINVI_ADMIN_UI_USERNAME: 'admin',
  PINVI_ADMIN_UI_PASSWORD_HASH: await hashAdminPassword('mocked-suite-only', 100_000),
  PINVI_ADMIN_UI_PASSWORD_DB: store,
  PINVI_ADMIN_UI_SESSION_SECRET: randomBytes(32).toString('hex'),
  PINVI_ADMIN_PROXY_SECRET: randomBytes(32).toString('hex'),
});
await import('../scripts/start-standalone.mjs');
