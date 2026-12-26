/**
 * 로컬·smoke용 관리자 로그인 준비. 저장소 파일을 만들고 첫 비밀번호의 해시를 출력한다. 운영은 Manager가 준비한다
 * (`docs/runbooks/admin-login.md`).
 *
 *   printf '%s' "$비밀번호" | node scripts/admin-login-init.mjs /절대/경로/password.sqlite [아이디]
 *
 * 비밀번호는 표준 입력으로만 받는다. 이미 있는 저장소는 덮어쓰지 않고 실패한다.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { text } from 'node:stream/consumers';
import { hashAdminPassword } from '@kor-travel/ui/admin-password';
import { initializePasswordStore } from '@kor-travel/ui/admin-password-rotation';

const [path = '', username = 'admin'] = process.argv.slice(2);
const password = (await text(process.stdin)).replace(/\r?\n$/, '');
if (password.length < 12) {
  console.error('비밀번호는 12자 이상이어야 합니다.');
  process.exit(1);
}
const hash = await hashAdminPassword(password);
if (path.startsWith('/')) mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
initializePasswordStore(path, username);

console.log(`# compose env 파일(infra/.env)
PINVI_ADMIN_UI_USERNAME=${username}
PINVI_ADMIN_UI_PASSWORD_HASH='${hash}'
# next dev(apps/web/.env.local)는 $를 변수로 읽으므로 앞에 \\를 붙인다
PINVI_ADMIN_UI_PASSWORD_HASH='${hash.replaceAll('$', '\\$')}'`);
