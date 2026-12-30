import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';

// n150 Playwright 러너가 node_modules volume을 재사용하기 전에 부르는 lockfile 트리 검사.
const script = path.resolve(import.meta.dirname, '../../../scripts/verify-node-modules-lock.mjs');
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function pkg(root: string, rel: string, version: string) {
  mkdirSync(path.join(root, rel), { recursive: true });
  writeFileSync(path.join(root, rel, 'package.json'), JSON.stringify({ version }));
}

function fixture(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'nm-lock-'));
  dirs.push(root);
  writeFileSync(
    path.join(root, 'package-lock.json'),
    JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': { name: 'root' },
        'packages/a': { version: '0.0.0' },
        'node_modules/@pinvi/a': { resolved: 'packages/a', link: true },
        'node_modules/left-pad': { version: '1.3.0' },
        'node_modules/@scope/x': { version: '2.0.0' },
        'node_modules/@scope/x/node_modules/left-pad': { version: '1.0.0' },
        'apps/web/node_modules/zod': { version: '4.0.0' },
        'node_modules/fsevents': { version: '2.3.3', optional: true },
      },
    }),
  );
  pkg(root, 'packages/a', '0.0.0');
  pkg(root, 'node_modules/left-pad', '1.3.0');
  pkg(root, 'node_modules/@scope/x', '2.0.0');
  pkg(root, 'node_modules/@scope/x/node_modules/left-pad', '1.0.0');
  pkg(root, 'apps/web/node_modules/zod', '4.0.0');
  mkdirSync(path.join(root, 'node_modules/@pinvi'), { recursive: true });
  symlinkSync(
    path.join(root, 'packages/a'),
    path.join(root, 'node_modules/@pinvi/a'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  // npm이 쓰는 점 파일·러너 stamp는 extraneous가 아니다.
  writeFileSync(path.join(root, 'node_modules/.package-lock.json'), '{}');
  writeFileSync(path.join(root, 'node_modules/.pinvi-install-key'), 'k\n');
  return root;
}

function verify(root: string) {
  return spawnSync(process.execPath, [script, root], { encoding: 'utf8', timeout: 20_000 });
}

it('lockfile과 같은 트리는 통과한다(플랫폼 optional 누락 허용)', () => {
  const result = verify(fixture());
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('6개 항목');
});

it('버전이 다르면 실패한다', () => {
  const root = fixture();
  pkg(root, 'node_modules/@scope/x/node_modules/left-pad', '1.0.1');
  const result = verify(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('version node_modules/@scope/x/node_modules/left-pad');
});

it('필수 패키지가 빠지면 실패한다(workspace 중첩 node_modules 포함)', () => {
  const root = fixture();
  rmSync(path.join(root, 'apps/web/node_modules/zod'), { recursive: true });
  const result = verify(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('missing apps/web/node_modules/zod');
});

it('lockfile에 없는 패키지가 있으면 실패한다', () => {
  const root = fixture();
  pkg(root, 'node_modules/evil', '1.0.0');
  pkg(root, 'node_modules/@scope/y', '1.0.0');
  const result = verify(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('extraneous node_modules/evil');
  expect(result.stderr).toContain('extraneous node_modules/@scope/y');
});

it('workspace link가 실제 디렉터리로 바뀌면 실패한다', () => {
  const root = fixture();
  rmSync(path.join(root, 'node_modules/@pinvi/a'), { recursive: true, force: true });
  pkg(root, 'node_modules/@pinvi/a', '0.0.0');
  const result = verify(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('not a link node_modules/@pinvi/a');
});

it('다른 workspace나 끊긴 링크는 재사용하지 않는다', () => {
  const root = fixture();
  const link = path.join(root, 'node_modules/@pinvi/a');
  const other = path.join(root, 'packages/b');
  pkg(root, 'packages/b', '0.0.0');
  rmSync(link);
  symlinkSync(other, link, process.platform === 'win32' ? 'junction' : 'dir');
  expect(verify(root).stderr).toContain('wrong link');
  rmSync(other, { recursive: true });
  expect(verify(root).stderr).toContain('broken link');
});

it('하위 의존성이 없는 패키지와 workspace 원본 밑의 추가 패키지도 거부한다', () => {
  const root = fixture();
  pkg(root, 'node_modules/left-pad/node_modules/@scope/extra', '1.0.0');
  pkg(root, 'packages/a/node_modules/extra', '1.0.0');
  const result = verify(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('extraneous node_modules/left-pad/node_modules/@scope/extra');
  expect(result.stderr).toContain('extraneous packages/a/node_modules/extra');
});
