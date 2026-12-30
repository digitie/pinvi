import { LegalLinks } from '../../../components/settings/LegalLinks';
import { Screen } from '../../../components/ui';
export default function LegalScreen() {
  return (
    <Screen hasHeader>
      <LegalLinks expanded />
    </Screen>
  );
}
