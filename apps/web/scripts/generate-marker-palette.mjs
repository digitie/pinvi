// 웹에 설치한 공용 색표에서 웹·모바일 겸용 자료를 만든다. 앱 실행 중에는 UI 패키지가 필요 없다.
import { writeFileSync } from 'node:fs';
import { MARKER_PALETTE } from '@kor-travel/ui/map-markers';

const palette = Object.fromEntries(
  Object.entries(MARKER_PALETTE).map(([code, { hex, name, labelColor }]) => [
    code,
    { hex, name, label_color: labelColor },
  ]),
);
writeFileSync(
  new URL('../../../packages/design-tokens/src/marker-palette.json', import.meta.url),
  JSON.stringify(palette, null, 2) + '\n',
);
