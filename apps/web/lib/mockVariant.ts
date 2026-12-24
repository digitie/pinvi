'use client';
/** 시안 전용 — 주소의 `?row=a|b`, `?opt=a|b`로 안을 바꿔 본다. 구현할 때 지운다. */
export function mockVariant(name: 'row' | 'opt'): 'a' | 'b' {
  if (typeof window === 'undefined') return 'b';
  return new URLSearchParams(window.location.search).get(name) === 'a' ? 'a' : 'b';
}
