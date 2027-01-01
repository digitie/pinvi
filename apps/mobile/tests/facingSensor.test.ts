import { expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ listen: vi.fn(), remove: vi.fn() }));
vi.mock('expo', () => ({
  requireOptionalNativeModule: () => ({ addListener: native.listen }),
}));
const { watchFacing } = await import('../lib/facingSensor.android');

it('기기의 자세로 구해 세워 들고 젖혀도 뒤집히지 않는다', async () => {
  let send: (held: object) => void = () => undefined;
  native.listen.mockImplementation((_: string, listen: typeof send) => {
    send = listen;
    return { remove: native.remove };
  });
  const read = vi.fn();
  const watch = await watchFacing(read);
  /** 동쪽을 보며 `pitch`만큼 세운 기기 */
  const east = (pitch: number) => {
    const [sin, cos] = [Math.sin((pitch * Math.PI) / 180), Math.cos((pitch * Math.PI) / 180)];
    return [0, cos, -sin, -1, 0, 0, 0, sin, cos];
  };
  for (const pitch of [0, 45, 89, 91, 120]) {
    send({ matrix: east(pitch), turned: 0, accuracy: 3 });
    expect(read.mock.lastCall![0].magnetic).toBeCloseTo(90);
  }
  expect(read.mock.lastCall![0]).toMatchObject({ north: null, accuracy: 3 });
  watch.remove();
  expect(native.remove).toHaveBeenCalled();
});
