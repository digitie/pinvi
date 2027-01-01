import { describe, expect, it } from 'vitest';
import { findDuplicates, splitPackage } from '../../../scripts/check-mobile-bundle.mjs';

const MAP = 'node_modules/@maplibre/maplibre-react-native/';
const view = (name: string) => `export default codegenNativeComponent<NativeProps>('${name}')`;
const check = (...files: [source: string, content?: string][]) =>
  findDuplicates(
    files.map(([source, content]) => ({ source, content })),
    () => true,
  ).problems;

describe('Android 번들의 네이티브 패키지', () => {
  it('한 벌이면 문제가 없다', () => {
    expect(
      check(
        [MAP + 'lib/commonjs/index.js'],
        [MAP + 'lib/commonjs/components/camera/Camera.js', view('MLRNCamera')],
        [MAP + 'lib/commonjs/components/images/Images.js', view('MLRNImages')],
      ),
    ).toEqual([]);
  });

  it('commonjs와 module이 함께 묶이면 뷰와 패키지를 모두 알린다', () => {
    const problems = check(
      [MAP + 'lib/commonjs/components/camera/Camera.js', view('MLRNCamera')],
      [MAP + 'lib/module/components/camera/Camera.js', view('MLRNCamera')],
    );
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('네이티브 뷰 MLRNCamera');
    expect(problems[1]).toContain('@maplibre/maplibre-react-native: 같은 모듈이 1개 두 벌');
  });

  it('판이 다른 같은 패키지가 두 자리에 설치되면 알린다', () => {
    expect(
      check(['node_modules/a/index.js'], ['node_modules/b/node_modules/a/index.js'])[0],
    ).toContain('설치된 자리가 둘 이상');
  });

  it('패키지 안의 자리를 나눈다', () => {
    expect(splitPackage('node_modules/b/node_modules/@c/d/lib/x.js')).toEqual({
      name: '@c/d',
      place: 'node_modules/b/node_modules/@c/d',
      file: 'lib/x.js',
    });
    expect(splitPackage('apps/mobile/app/index.tsx')).toBeNull();
  });
});
