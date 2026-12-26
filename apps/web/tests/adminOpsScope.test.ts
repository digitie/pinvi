import { expect, it } from 'vitest';
import { adminOpsScope } from '@/lib/admin-ops-session';

it('순서와 중복은 무시하고 세션과 조치·화면·토픽 회수는 구분한다', () => {
  const grants = { actions: ['ack', 'mute'], capabilities: ['failures'], topics: ['failure.signature'] };
  const scope = adminOpsScope('a', grants);
  expect(adminOpsScope('a', { ...grants, actions: ['mute', 'ack', 'ack'] })).toBe(scope);
  expect(adminOpsScope('b', grants)).not.toBe(scope);
  for (const key of ['actions', 'capabilities', 'topics']) {
    expect(adminOpsScope('a', { ...grants, [key]: [] })).not.toBe(scope);
  }
});
