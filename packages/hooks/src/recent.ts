import { useCallback, useEffect, useState } from 'react';

interface Storage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
}

// 화면을 닫았다 바로 다시 열어도 직전 저장이 끝난 뒤 읽는다.
let pending = Promise.resolve();

type Account = Promise<string | null> | string | null | undefined | (() => Promise<string>);
function useRecentList(
  account: Account,
  storage: () => Storage | Promise<Storage>,
  min: number,
  max: number,
  email = false,
) {
  const [snapshot, setSnapshot] = useState<{ account: typeof account; terms: string[] }>();
  const terms = snapshot && snapshot.account === account ? snapshot.terms : [];

  const change = useCallback(
    (transform?: (items: string[]) => string[]) => {
      let active = true;
      pending = pending
        .then(async () => {
          const id = typeof account === 'function' ? await account() : await account;
          if (!id) return;
          const key = (email ? 'pinvi.recentInviteEmails.v1.' : 'pinvi:map-search:v1:') + id;
          const device = await storage();
          const raw = await device.getItem(key);
          let parsed: unknown;
          try {
            parsed = JSON.parse(raw ?? '[]');
          } catch {
            parsed = [];
          }
          const items = Array.isArray(parsed)
            ? parsed.filter(
                (v): v is string =>
                  typeof v === 'string' &&
                  v.trim() === v &&
                  v.length >= min &&
                  v.length <= max &&
                  (!email || v.includes('@')),
              )
            : [];
          const next = [...new Set(transform ? transform(items) : items)].slice(0, 10);
          if (transform) {
            if (next.length) await device.setItem(key, JSON.stringify(next));
            else await device.removeItem(key);
          }
          if (active) setSnapshot({ account, terms: next });
        })
        .catch(() => {
          // 기기 저장소를 사용할 수 없어도 장소 검색은 계속한다.
          if (active) setSnapshot({ account, terms: [] });
        });
      return () => {
        active = false;
      };
    },
    [account, storage, min, max, email],
  );

  useEffect(() => {
    if (account) return change();
  }, [account, change]);

  return {
    terms,
    save(term: string) {
      if (term.length >= min && term.length <= max)
        change((items) => [
          term,
          ...items.filter((t) => !email || t.toLowerCase() !== term.toLowerCase()),
        ]);
    },
    remove(term: string) {
      change((items) => items.filter((item) => item !== term));
    },
    clear() {
      change(() => []);
    },
  };
}

export function useMapSearchHistory(
  account: Account,
  storage: () => Storage | Promise<Storage>,
  min: number,
  max: number,
) {
  return useRecentList(account, storage, min, max);
}
export function useRecentInviteEmails(account: Account, storage: () => Storage | Promise<Storage>) {
  const { terms, save, remove, clear } = useRecentList(account, storage, 3, 320, true);
  return { emails: terms, remember: save, remove, clear };
}
