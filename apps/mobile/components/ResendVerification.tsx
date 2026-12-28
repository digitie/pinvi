import { useRef, useState } from 'react';
import { api } from '../lib/api';
import { Button, ErrorBanner, Muted } from './ui';

export function ResendVerification({ email }: { email: string }) {
  const locked = useRef(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  async function send() {
    if (locked.current) return;
    locked.current = true;
    setState('sending');
    try {
      await api.auth.resendVerification({ email });
      setState('sent');
    } catch {
      setState('error');
    } finally {
      locked.current = false;
    }
  }
  return (
    <>
      <Button
        label="인증 메일 다시 보내기"
        variant="secondary"
        loading={state === 'sending'}
        onPress={send}
      />
      {state === 'sent' && (
        <Muted>재발송을 요청했습니다. 받은편지함과 스팸함을 확인해 주세요.</Muted>
      )}
      <ErrorBanner
        message={state === 'error' ? '재발송하지 못했습니다. 잠시 후 다시 시도해 주세요.' : null}
      />
    </>
  );
}
