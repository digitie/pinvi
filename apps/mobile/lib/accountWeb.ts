import { mobileConfig } from './config';

// API와 웹의 origin이 다르면 명시한 웹 URL을 우선한다.
export function accountWebOrigin() {
  const override = process.env.EXPO_PUBLIC_PINVI_WEB_URL;
  try {
    const url = new URL(override || mobileConfig.apiBaseUrl);
    if (
      url.protocol !== 'https:' &&
      !(mobileConfig.buildProfile === 'local' && url.protocol === 'http:')
    )
      return '';
    if (override) return url.origin;
    return url.origin
      .replace('://pinvi-api.', '://pinvi.')
      .replace('://api.pinvi.', '://pinvi.')
      .replace(/:12801$/, ':12805');
  } catch {
    return '';
  }
}
