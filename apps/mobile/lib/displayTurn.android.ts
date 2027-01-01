import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ displayTurn?: () => number }>('PinviRange');

/** 화면이 기기의 처음 방향에서 시계 반대 방향으로 돌아간 각도(0·90·180·270). */
export const displayTurn = () => native?.displayTurn?.() ?? 0;
