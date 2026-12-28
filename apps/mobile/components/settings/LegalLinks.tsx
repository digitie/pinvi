import { View } from 'react-native';
import { LEGAL_DOC_LINKS } from '@pinvi/domain';
import { PolicyLink } from '../PolicyLink';
import { Muted } from '../ui';

export function LegalLinks({ expanded = false }: { expanded?: boolean }) {
  return (
    <View className="mt-6 gap-2">
      <Muted>약관·정책 · 외부 브라우저에서 열기</Muted>
      <View
        className={
          expanded ? 'gap-pv-seam overflow-hidden rounded-pv-group' : 'flex-row flex-wrap gap-x-4'
        }
      >
        {LEGAL_DOC_LINKS.map((doc) => (
          <View key={doc.slug} className={expanded ? 'bg-surface-soft px-4 py-1' : undefined}>
            <PolicyLink {...doc} inline={doc.label} />
          </View>
        ))}
      </View>
    </View>
  );
}
