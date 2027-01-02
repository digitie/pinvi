import * as WebBrowser from 'expo-web-browser';
import { ApiError } from '@pinvi/api-client';
import { carConnectErrorText, friendlyErrorText } from '@pinvi/domain';
import type { CarConnected } from '@pinvi/schemas';
import { api } from './api';

const REDIRECT_URL = 'pinvi://car';

/** 마지막으로 마친 연결. 한 번만 쓸 수 있는 값이다. */
let finished: { connect: string; answer: Promise<unknown> } | undefined;

/**
 * 현대자동차에서 돌아온 주소의 값으로 연결을 마친다. 브라우저에 있는 동안 Android가 화면을 정리하면 같은 값이
 * 기다리던 곳과 새 화면에 함께 온다. 나중에 온 쪽은 같은 답을 기다렸다가 null을 받고, 실패면 함께 알린다.
 */
export async function finishCarLink(link: {
  connect?: string | null;
  error?: string | null;
}): Promise<CarConnected | null> {
  if (link.error || !link.connect) throw new Error(carConnectErrorText(link.error ?? 'expired'));
  if (finished?.connect === link.connect) return finished.answer.then(() => null);
  const answer = api.car.complete(link.connect);
  finished = { connect: link.connect, answer };
  return answer;
}

/** 브라우저에서 현대자동차 로그인을 열고 연결을 마친다. 사용자가 닫으면 null. */
export async function connectCar(): Promise<CarConnected | null> {
  const { authorize_url } = await api.car.connect('app');
  // 따로 띄우면(기본값) 앱이 꺼졌다 켜진 뒤 전에 열어 둔 로그인 탭이 다시 나와, 지난 시도로 로그인하게 된다.
  const result = await WebBrowser.openAuthSessionAsync(authorize_url, REDIRECT_URL, {
    createTask: false,
  });
  if (result.type !== 'success' || !result.url) return null;
  const params = new URL(result.url).searchParams;
  return finishCarLink({ connect: params.get('connect'), error: params.get('connect_error') });
}

/** 서버가 적은 까닭이 있으면 그대로 보인다. */
export function carErrorText(error: unknown): string {
  return error instanceof ApiError && /[가-힣]/.test(error.message)
    ? error.message
    : friendlyErrorText(error);
}
