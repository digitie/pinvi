import { View } from 'react-native';
import { LEGAL_DOC_LINKS } from '@pinvi/domain';
import { PolicyLink } from '../../../components/PolicyLink';
import { Screen, Muted } from '../../../components/ui';

export default function LegalScreen() {
  return (
    <Screen hasHeader>
      <View className="gap-3">
        <Muted>선택한 문서를 웹 브라우저에서 엽니다.</Muted>
        {LEGAL_DOC_LINKS.map((doc) => (
          <PolicyLink key={doc.slug} {...doc} />
        ))}
      </View>
    </Screen>
  );
}
