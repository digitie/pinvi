// 배포 이미지와 같은 파일로 웹을 띄운다(Dockerfile의 runtime 단계와 같은 배치). 먼저 `npm run build`를 실행한다.
//   node scripts/start-standalone.mjs [host] [port]
// 저장소 밖에서 띄운다. 안에서 띄우면 빠진 모듈을 위쪽 node_modules에서 찾아 시험이 통과한다.
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [host = '127.0.0.1', port = '12805'] = process.argv.slice(2);
const web = path.resolve(import.meta.dirname, '..');
const root = mkdtempSync(path.join(tmpdir(), 'pinvi-web-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));

const app = path.join(root, 'apps/web');
cpSync(path.join(web, '.next/standalone'), root, { recursive: true, verbatimSymlinks: true });
cpSync(path.join(web, 'public'), path.join(app, 'public'), { recursive: true });
cpSync(path.join(web, '.next/static'), path.join(app, '.next/static'), { recursive: true });

const child = spawn(process.execPath, ['server.js'], {
  cwd: app,
  // 시험의 route.fetch는 놀던 연결을 다시 쓴다. 기본값(5초)이면 서버가 닫는 순간과 겹쳐 ECONNRESET이 난다.
  // 시험이 도는 동안 서버가 먼저 닫지 않게 한 시간으로 둔다.
  env: { KEEP_ALIVE_TIMEOUT: '3600000', ...process.env, HOSTNAME: host, PORT: port },
  stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 1));
