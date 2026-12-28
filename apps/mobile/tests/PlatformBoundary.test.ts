import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it, expect } from 'vitest';

const root = resolve(fileURLToPath(import.meta.url), '../..');
function check(paths: string[], forbidden: RegExp) {
  const violations: string[] = [];
  for (const dir of paths) {
    const base = resolve(root, dir);
    for (const name of readdirSync(base, { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
      const source = readFileSync(join(base, name), 'utf8');
      if (forbidden.test(source)) violations.push(join(dir, name));
    }
  }
  expect(violations).toEqual([]);
}

it('앱은 웹 앱 내부 모듈과 WebView에 의존하지 않는다', () => {
  check(
    ['app', 'components', 'lib'],
    /(?:from\s*|(?:import|require)\s*\(?\s*)['"](?:react-native-webview|expo-dom-webview|expo\/dom|(?:\.\.\/)+web\/|@pinvi\/web)|^\s*['"]use dom['"]/m,
  );
});
it('공용 로직에는 플랫폼별 화면 모듈을 가져오지 않는다', () => {
  check(
    ['../../packages/domain/src', '../../packages/hooks/src'],
    /(?:from\s*|(?:import|require)\s*\(?\s*)['"](?:next|react-dom|react-native|expo)(?:['"/-])/,
  );
});
