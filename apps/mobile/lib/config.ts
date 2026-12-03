import Constants from 'expo-constants';

const DEFAULT_API_BASE_URL = 'http://localhost:12801';
const DEFAULT_VWORLD_TOKEN_PATH = '/mobile/vworld/token';

type PinviExtra = {
  apiBaseUrl?: string;
  vworld?: {
    keySource?: 'server-issued';
    tokenPath?: string;
    bundledApiKey?: false;
  };
};

const pinviExtra = Constants.expoConfig?.extra?.pinvi as PinviExtra | undefined;

const apiBaseUrl =
  process.env.EXPO_PUBLIC_PINVI_API_URL ?? pinviExtra?.apiBaseUrl ?? DEFAULT_API_BASE_URL;

/**
 * EAS build profile(`eas.json` 각 profile의 `env.EXPO_PUBLIC_PINVI_BUILD_PROFILE`). 로컬 Metro·export는 `local`.
 * 진단 정보(오류 스택 등)를 운영(`production`) 빌드에서만 숨기는 데 쓴다.
 */
const buildProfile = process.env.EXPO_PUBLIC_PINVI_BUILD_PROFILE ?? 'local';

export const mobileConfig = {
  apiBaseUrl,
  buildProfile,
  vworld: {
    keySource: 'server-issued',
    tokenPath: pinviExtra?.vworld?.tokenPath ?? DEFAULT_VWORLD_TOKEN_PATH,
    bundledApiKey: false,
  },
} as const;

export function getVWorldTokenUrl(): string {
  return new URL(mobileConfig.vworld.tokenPath, mobileConfig.apiBaseUrl).toString();
}
