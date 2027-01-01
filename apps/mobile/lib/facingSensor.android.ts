import { requireOptionalNativeModule } from 'expo';
import { matrixHeading } from '@pinvi/domain';
import type { Facing } from './facingSensor';

type Held = { matrix: number[]; turned: number; accuracy: number };
const native = requireOptionalNativeModule<{
  addListener: (name: 'onHold', listen: (held: Held) => void) => { remove: () => void };
}>('PinviRange');

/** 자세 센서는 권한 없이 읽는다. */
export const canWatchFacing = async (_ask: boolean) => true;

/**
 * 휴대폰이 보는 쪽을 듣는다. expo-location의 나침반은 기기 위쪽의 방위라 세워 들어 수직을 넘기면 180° 뒤집힌다.
 * 기기의 자세를 받아 눕히면 화면 위쪽, 세우면 카메라 쪽을 쓴다.
 */
export async function watchFacing(read: (facing: Facing) => void) {
  if (!native) throw new Error('방향 센서를 읽는 모듈이 없습니다.');
  return native.addListener('onHold', ({ matrix, turned, accuracy }) =>
    read({ north: null, magnetic: matrixHeading(matrix, turned), accuracy }),
  );
}
