import { markerGlyphName } from '@pinvi/domain';
import { Glyph } from './Glyph';

/**
 * Android의 SVG 경로 파서는 외부 maki 파일의 XML 공백 참조(&#xA; 등)를
 * 좌표로 읽다가 UI 스레드에서 종료될 수 있다. 원격 경로는 네이티브로 넘기지 않는다.
 */
export function MarkerIcon({ icon, size, color }: { icon: string; size: number; color: string }) {
  return <Glyph name={markerGlyphName(icon) ?? 'MapPin'} size={size} color={color} />;
}
