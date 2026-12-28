import { View } from 'react-native';
import { LEGAL_DOC_LINKS } from '@pinvi/domain';
import { PolicyLink } from '../PolicyLink';
import { Muted } from '../ui';

export function LegalLinks() {
  return (
    <View className="mt-5 border-t border-hairline pt-4">
      <Muted>약관·정책 · 외부 브라우저에서 열기</Muted>
      <View className="flex-row flex-wrap gap-x-4">
        {LEGAL_DOC_LINKS.map((doc) => (
          <PolicyLink key={doc.slug} {...doc} inline={doc.label} />
        ))}
      </View>
    </View>
  );
}
