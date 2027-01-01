// Android 번들에 네이티브 패키지가 두 벌 들어갔는지 확인한다.
// 한 패키지를 require와 import로 섞어 부르면 commonjs와 module 파일이 함께 묶일 수 있다.
// 그러면 같은 네이티브 뷰를 두 번 등록해 그 화면을 여는 순간 앱이 꺼진다. 시험의 대역으로는 드러나지 않는다.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 지도 라이브러리가 목록에 없으면 번들을 잘못 읽은 것이다.
const EXPECTED = '@maplibre/maplibre-react-native';
const NATIVE_VIEW =
  /\b(?:codegenNativeComponent|requireNativeComponent)\s*(?:<[^()]*?>)?\s*\)?\s*\(\s*['"]([\w.]+)['"]/g;

/** 'node_modules/a/node_modules/@b/c/lib/x.js' → 설치된 자리와 그 안의 파일 */
export function splitPackage(source) {
  const at = source.lastIndexOf('node_modules/');
  if (at < 0) return null;
  const parts = source.slice(at + 'node_modules/'.length).split('/');
  const name = parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join('/');
  const file = parts.slice(name.split('/').length).join('/');
  return { name, place: source.slice(0, at) + 'node_modules/' + name, file };
}

/** 빌드 종류만 다른 폴더를 지운 이름. 같은 모듈의 commonjs와 module 파일이 같은 이름이 된다. */
const sameModule = (file) =>
  file
    .split('/')
    .filter((part) => !/^(src|lib|dist|build|commonjs|cjs|module|esm|es|mjs)$/.test(part))
    .join('/')
    .replace(/(\.(native|android|cjs|mjs|esm))*\.[cm]?[jt]sx?$/, '');

/** 번들에 든 파일에서 두 벌이 된 것을 찾는다. `isNative`는 그 자리의 패키지에 네이티브 코드가 있는지 답한다. */
export function findDuplicates(modules, isNative) {
  const packages = new Map();
  const views = new Map();
  for (const { source, content } of modules) {
    for (const [, view] of (content ?? '').matchAll(NATIVE_VIEW))
      views.set(view, new Set(views.get(view)).add(source));
    const found = splitPackage(source);
    if (!found || !isNative(found.place)) continue;
    const files = packages.get(found.name) ?? [];
    packages.set(found.name, [...files, { ...found, source }]);
  }
  const problems = [];
  for (const [view, sources] of views)
    if (sources.size > 1) problems.push(`네이티브 뷰 ${view}: ${[...sources].join(', ')}`);
  for (const [name, files] of packages) {
    const places = new Set(files.map((file) => file.place));
    if (places.size > 1) problems.push(`${name}: 설치된 자리가 둘 이상 ${[...places].join(', ')}`);
    const builds = new Map();
    for (const { place, file } of files) {
      const key = place + '/' + sameModule(file);
      builds.set(key, [...(builds.get(key) ?? []), file]);
    }
    const pairs = [...builds.values()].filter(
      (group) => new Set(group.map((file) => path.posix.dirname(file))).size > 1,
    );
    if (pairs.length)
      problems.push(`${name}: 같은 모듈이 ${pairs.length}개 두 벌(예: ${pairs[0].join(', ')})`);
  }
  return { problems, packages: [...packages.keys()].sort(), views: views.size };
}

function readBundle(directory) {
  const map = readdirSync(directory, { recursive: true })
    .map(String)
    .find((file) => file.endsWith('.map'));
  if (!map) throw new Error('소스맵이 없습니다. export:android를 --source-maps로 실행하세요.');
  const { sources, sourcesContent = [] } = JSON.parse(
    readFileSync(path.join(directory, map), 'utf8'),
  );
  return sources.map((source, i) => ({
    source: source.replaceAll('\\', '/').replace(ROOT.replaceAll('\\', '/'), '').replace(/^\//, ''),
    content: sourcesContent[i],
  }));
}

function hasNativeCode(place) {
  const folder = path.join(ROOT, place);
  return ['android', 'expo-module.config.json'].some((name) => existsSync(path.join(folder, name)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const modules = readBundle(path.resolve(process.argv[2] ?? 'dist/android'));
  const { problems, packages, views } = findDuplicates(modules, hasNativeCode);
  if (!packages.includes(EXPECTED)) problems.push(`${EXPECTED}가 번들에 보이지 않습니다.`);
  if (!views)
    problems.push('네이티브 뷰를 하나도 찾지 못했습니다. 소스맵이나 찾는 식을 확인하세요.');
  if (problems.length) {
    console.error('네이티브 패키지 검사 실패\n- ' + problems.join('\n- '));
    process.exit(1);
  }
  console.log(`네이티브 패키지 ${packages.length}개, 뷰 ${views}개가 한 벌씩 묶임`);
  console.log(packages.join(', '));
}
