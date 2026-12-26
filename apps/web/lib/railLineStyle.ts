import { railLinePaint } from '@pinvi/domain';
import type { CSSProperties } from 'react';

/** 노선 색으로 그리는 자리. 색을 모르는 노선은 빈 값이라 원래의 검은색이 남는다. */
export function railLineStyle(identityKey: string): {
  /** 띠와 이름표. 밝은 색도 흰 바탕과 구분되게 안쪽에 가는 테두리를 둔다. */
  fill?: CSSProperties;
  /** 테두리가 있는 칸. */
  border?: CSSProperties;
} {
  const paint = railLinePaint(identityKey);
  if (!paint) return {};
  return {
    fill: {
      backgroundColor: paint.background,
      color: paint.text,
      boxShadow: `inset 0 0 0 1px ${paint.edge}`,
    },
    border: { borderColor: paint.edge },
  };
}
