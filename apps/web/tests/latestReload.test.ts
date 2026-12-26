import { expect, it, vi } from 'vitest';
import { createLatestReload, createSequencedReload } from '../lib/latestReload';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// #699 SHR-032: 실시간 이벤트로 시작된 재조회가 진행 중일 때 메모 PATCH가 끝나고 `reload()`를 부르면,
// 그 호출은 PATCH 전에 출발한 조회 결과(메모 없음)로 끝나면 안 된다.
it('진행 중 조회보다 늦게 부른 reload는 그 뒤에 출발한 조회 결과로 끝난다', async () => {
  const calls: ReturnType<typeof deferred<string>>[] = [];
  const reload = createLatestReload(() => {
    const call = deferred<string>();
    calls.push(call);
    return call.promise;
  });

  const early = reload(); // 실시간 재조회(PATCH 전 출발)
  expect(calls).toHaveLength(1);
  const afterSave = reload(); // PATCH 성공 뒤
  const alsoAfterSave = reload(); // 같은 대기 조회에 합류
  expect(calls).toHaveLength(1); // 동시 조회는 하나뿐

  calls[0]!.resolve('메모 없음');
  expect(await early).toBe('메모 없음');
  await vi.waitFor(() => expect(calls).toHaveLength(2)); // 끝난 뒤 한 번 더 읽는다
  calls[1]!.resolve('메모 있음');
  expect(await afterSave).toBe('메모 있음');
  expect(await alsoAfterSave).toBe('메모 있음');

  // 진행 중이 없으면 새로 하나만 읽는다.
  const later = reload();
  expect(calls).toHaveLength(3);
  calls[2]!.resolve('최신');
  expect(await later).toBe('최신');
});

it('진행 중 조회가 실패해도 대기한 reload는 새로 읽는다', async () => {
  const calls: ReturnType<typeof deferred<string>>[] = [];
  const reload = createLatestReload(() => {
    const call = deferred<string>();
    calls.push(call);
    return call.promise;
  });
  const early = reload();
  const queued = reload();
  calls[0]!.reject(new Error('fixture'));
  await expect(early).rejects.toThrow('fixture');
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  calls[1]!.resolve('복구');
  expect(await queued).toBe('복구');
});

// #733: 조회마다 출발 순번을 받고, startedFetches()는 지금까지 출발한 조회 수다.
it('createSequencedReload는 출발 순서대로 순번을 매긴다', async () => {
  const calls: { seq: number; call: ReturnType<typeof deferred<number>> }[] = [];
  const loader = createSequencedReload((seq) => {
    const call = deferred<number>();
    calls.push({ seq, call });
    return call.promise;
  });
  expect(loader.startedFetches()).toBe(0);
  const first = loader.reload();
  expect(loader.startedFetches()).toBe(1);
  const queued = loader.reload(); // 진행 중 → 끝난 뒤 한 번 더
  expect(loader.startedFetches()).toBe(1);
  calls[0]!.call.resolve(calls[0]!.seq);
  expect(await first).toBe(1);
  await vi.waitFor(() => expect(loader.startedFetches()).toBe(2));
  calls[1]!.call.resolve(calls[1]!.seq);
  expect(await queued).toBe(2);
});

// #973 리뷰: 다시 받기가 겹쳐 둘 다 실패해도 보던 화면을 지켜야 한다.
it('조용한 재조회는 겹쳐도 조용하고, 일반 호출이 함께 기다리면 일반 조회다', async () => {
  const calls: { quiet: boolean; call: ReturnType<typeof deferred<null>> }[] = [];
  const loader = createSequencedReload((_seq, quiet) => {
    const call = deferred<null>();
    calls.push({ quiet, call });
    return call.promise;
  });
  const finish = async (index: number) => {
    await vi.waitFor(() => expect(calls).toHaveLength(index + 1));
    calls[index]!.call.resolve(null);
  };
  const first = loader.reloadQuietly();
  const second = loader.reloadQuietly();
  await finish(0);
  await finish(1);
  await Promise.all([first, second]);
  expect(calls.map((item) => item.quiet)).toEqual([true, true]);

  // 일반 조회 중에 조용히 불러도 그 조회의 실패를 숨기지 않는다.
  const asked = loader.reload();
  const after = loader.reloadQuietly();
  await finish(2);
  await finish(3);
  await Promise.all([asked, after]);
  expect(calls.slice(2).map((item) => item.quiet)).toEqual([false, true]);

  const quiet = loader.reloadQuietly();
  const joined = [loader.reloadQuietly(), loader.reload()];
  await finish(4);
  await finish(5);
  await Promise.all([quiet, ...joined]);
  expect(calls.slice(4).map((item) => item.quiet)).toEqual([true, false]);
});
