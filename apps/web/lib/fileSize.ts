import { formatBytes as formatOpsBytes } from '@kor-travel/ui/ops';

/** 첨부 파일과 한도는 KiB까지 정수, MiB부터 소수 한 자리로 표시한다. */
export function formatBytes(bytes: number | null | undefined): string {
  return formatOpsBytes(bytes, { base: 1024, digits: bytes != null && bytes >= 1024 ** 2 ? 1 : 0 });
}

/** 프로필 사진에서는 0도 크기 기록이 없다는 뜻으로 표시한다. */
export function formatAvatarSize(bytes: number | null | undefined): string {
  return bytes == null || bytes === 0 ? '크기 기록 없음' : formatBytes(bytes);
}
