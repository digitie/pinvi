import { useState } from 'react';
import { Linking } from 'react-native';
import { legalDocHref, type LEGAL_DOC_LINKS } from '@pinvi/domain';
import { accountWebOrigin } from '../lib/accountWeb';
import { Button, ErrorBanner } from './ui';

export function PolicyLink({
  slug,
  label,
}: {
  slug: (typeof LEGAL_DOC_LINKS)[number]['slug'];
  label: string;
}) {
  const [error, setError] = useState(false);
  async function open() {
    setError(false);
    try {
      const origin = accountWebOrigin();
      if (!origin) throw new Error('웹 주소를 확인하세요.');
      await Linking.openURL(origin + legalDocHref(slug));
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <Button variant="secondary" label={label} onPress={() => void open()} />
      {error && <ErrorBanner message="문서를 열지 못했습니다. 브라우저 설정을 확인해 주세요." />}
    </>
  );
}
