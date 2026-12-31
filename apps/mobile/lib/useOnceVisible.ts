import { useState } from 'react';
import { Share } from 'react-native';
import { Alert } from './alert';
import { copyText } from './copyText';
import { askLeaveLink, askLeaveToken, useDiscard } from './useBack';

const asks = { 링크: askLeaveLink, 토큰: askLeaveToken };

/**
 * 지금만 보이는 링크나 토큰. 복사하거나 공유하지 않았으면 닫기 전에 한 번 묻는다.
 * 숨기는 단추는 `guard`로 감싸고, 페이지에 보이면 `draft`를 `useDiscardPage`에도 넘긴다.
 */
export function useOnceVisible(value: string | null | undefined, name: keyof typeof asks) {
  const [kept, setKept] = useState<string | null>(null);
  const copied = !!value && kept === value;
  const draft = { dirty: !!value && !copied, ask: asks[name] };
  const guard = useDiscard(draft);
  async function copy() {
    if (!value) return;
    if (await copyText(value)) setKept(value);
    else Alert.alert('복사하지 못했습니다. 길게 눌러 복사해 주세요.');
  }
  async function share() {
    if (!value) return;
    const { action } = await Share.share({ message: value });
    if (action !== Share.dismissedAction) setKept(value);
  }
  return { draft, guard, copied, copy, share };
}
