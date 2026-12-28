import { afterEach, expect, it, vi } from 'vitest';
import {
  accountPasswordError,
  accountResetToken,
  profileCompletion,
  saveAccountAvatar,
} from './accountProfile';

const origin = 'https://web.example.org';
const token = 'x'.repeat(43);
const link = origin + '/reset-password?token=' + token;
afterEach(() => vi.unstubAllGlobals());
it('비밀번호 링크는 지정한 웹 origin, 경로와 단일 토큰만 허용한다', () => {
  expect(accountResetToken(link, origin)).toBe(token);
  for (const invalid of [
    link.replace('web.', 'other.'),
    link.replace('reset-', ''),
    link.slice(0, -1),
    link + '&token=' + token,
    'bad',
  ]) {
    expect(accountResetToken(invalid, origin)).toBeNull();
  }
  expect(accountPasswordError('short', 'short')).toBeTruthy();
  expect(accountPasswordError('abcd1234', 'abcd1235')).toBeTruthy();
  expect(accountPasswordError('abcd1234', 'abcd1234')).toBeNull();
});
it('필수 동의와 닉네임을 검사하고 선택 동의는 체크한 항목만 포함한다', () => {
  const checked = {
    tos: true,
    privacy: true,
    lbs_tos: true,
    location_collection: true,
    marketing: true,
  };
  expect(profileCompletion('   ', checked)).toBeNull();
  expect(profileCompletion('봄', { ...checked, tos: false })).toBeNull();
  const data = profileCompletion(' 봄 ', checked);
  expect(data?.nickname).toBe('봄');
  expect(data?.consents.map((c) => c.consent_type)).toEqual(Object.keys(checked));
});
const upload = {
  bucket: 'user',
  storage_key: 'photo',
  upload_url: 'https://storage.example.org/photo',
  headers: { 'Content-Type': 'image/png' },
  max_upload_bytes: 5,
};
const image = { name: 'photo.png', size: 1, type: 'image/png', body: async () => new Blob(['x']) };
function setup() {
  const auth = { createAvatarUploadUrl: vi.fn().mockResolvedValue(upload), updateAvatar: vi.fn() };
  const put = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', put);
  return { auth, put };
}
it('업로드 성공 뒤에만 사진 메타데이터를 적용한다', async () => {
  const { auth, put } = setup();
  await saveAccountAvatar(auth, image, () => true);
  expect(put).toHaveBeenCalledWith(upload.upload_url, {
    method: 'PUT',
    headers: upload.headers,
    body: expect.any(Blob),
  });
  expect(auth.updateAvatar).toHaveBeenCalledWith({
    bucket: 'user',
    storage_key: 'photo',
    byte_size: 1,
    content_type: 'image/png',
    public_url: null,
  });
});
it('파일 검증 실패 또는 PUT 실패 시 적용하지 않는다', async () => {
  const { auth, put } = setup();
  await expect(
    saveAccountAvatar(auth, { ...image, type: 'text/html' }, () => true),
  ).rejects.toThrow('INVALID_IMAGE');
  expect(auth.createAvatarUploadUrl).not.toHaveBeenCalled();
  await expect(saveAccountAvatar(auth, { ...image, size: 6 }, () => true)).rejects.toThrow(
    'IMAGE_TOO_LARGE',
  );
  expect(put).not.toHaveBeenCalled();
  put.mockResolvedValueOnce({ ok: false, status: 500, text: async () => '' });
  await expect(saveAccountAvatar(auth, image, () => true)).rejects.toThrow();
  expect(auth.updateAvatar).not.toHaveBeenCalled();
});
it('PUT 도중 계정을 바꾸면 새 계정에 이전 사진을 적용하지 않는다', async () => {
  const { auth, put } = setup();
  let active = true;
  put.mockImplementationOnce(async () => {
    active = false;
    return { ok: true };
  });
  await saveAccountAvatar(auth, image, () => active);
  expect(put).toHaveBeenCalledOnce();
  expect(auth.updateAvatar).not.toHaveBeenCalled();
});
