import * as WebBrowser from 'expo-web-browser';
import { ApiError } from '@pinvi/api-client';
import { carConnectErrorText, friendlyErrorText } from '@pinvi/domain';
import type { MyCar } from '@pinvi/schemas';
import { api } from './api';

const REDIRECT_URL = 'pinvi://car';

/** 현대자동차에서 돌아온 주소의 값으로 연결을 마친다. */
export async function finishCarLink(link: {
  connect?: string | null;
  error?: string | null;
}): Promise<MyCar> {
  if (link.error || !link.connect) throw new Error(carConnectErrorText(link.error ?? 'expired'));
  return api.car.complete(link.connect);
}

/** 브라우저에서 현대자동차 로그인을 열고 연결을 마친다. 사용자가 닫으면 null. */
export async function connectCar(): Promise<MyCar | null> {
  const { authorize_url } = await api.car.connect('app');
  const result = await WebBrowser.openAuthSessionAsync(authorize_url, REDIRECT_URL);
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
