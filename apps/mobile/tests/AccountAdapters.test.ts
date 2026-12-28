import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountWebOrigin } from '../lib/accountWeb';
import { pickAccountPhoto } from '../lib/pickAccountPhoto';
import { pickAccountPhoto as pickWeb } from '../lib/pickAccountPhoto.web';

const state = vi.hoisted(() => ({
  pick: vi.fn(),
  config: { apiBaseUrl: '', buildProfile: 'local' },
}));
vi.mock('../lib/config', () => ({ mobileConfig: state.config }));
vi.mock('expo-file-system', () => ({ File: { pickFileAsync: state.pick } }));
beforeEach(() => {
  vi.stubEnv('EXPO_PUBLIC_PINVI_WEB_URL', '');
  state.config.buildProfile = 'local';
  state.config.apiBaseUrl = 'http://localhost:12801/api/v1';
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('로컬 API 포트를 웹으로 변환하고 명시한 웹 주소를 우선한다', () => {
  expect(accountWebOrigin()).toBe('http://localhost:12805');
  state.config.apiBaseUrl = 'https://pinvi-api.example.org/api/v1';
  expect(accountWebOrigin()).toBe('https://pinvi.example.org');
  vi.stubEnv('EXPO_PUBLIC_PINVI_WEB_URL', 'https://web.example.org/path');
  expect(accountWebOrigin()).toBe('https://web.example.org');
});
it.each([':bad', 'javascript:alert(1)', 'http://example.org'])(
  '운영에서 잘못된 주소 %s 거부',
  (url) => {
    state.config.buildProfile = 'production';
    vi.stubEnv('EXPO_PUBLIC_PINVI_WEB_URL', url);
    expect(accountWebOrigin()).toBe('');
  },
);
it('사진 선택 취소는 파일을 읽지 않고 종료한다', async () => {
  state.pick.mockResolvedValueOnce({ result: null });
  expect(await pickAccountPhoto()).toBeNull();
});
it('기기 파일 읽기 실패 시 응답 본문을 업로드하지 않는다', async () => {
  state.pick.mockResolvedValueOnce({
    result: { name: 'a.jpg', size: 1, type: 'image/jpeg', uri: 'content://local/1' },
  });
  const blob = vi.fn();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, blob }));
  const file = await pickAccountPhoto();
  await expect(file?.body()).rejects.toThrow('PHOTO_READ_FAILED');
  expect(blob).not.toHaveBeenCalled();
});
it('웹 파일 선택과 취소를 구분한다', async () => {
  const file = new File(['a'], 'a.png', { type: 'image/png' });
  vi.spyOn(HTMLInputElement.prototype, 'click')
    .mockImplementationOnce(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [file] });
      this.dispatchEvent(new Event('change'));
    })
    .mockImplementationOnce(function (this: HTMLInputElement) {
      this.dispatchEvent(new Event('cancel'));
    });
  const selected = await pickWeb();
  expect(await selected?.body()).toBe(file);
  expect(await pickWeb()).toBeNull();
});
