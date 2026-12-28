import { LegalLinks } from '../../../components/settings/LegalLinks';
import { Heading, Screen } from '../../../components/ui';
export default function LegalScreen() {
  return (
    <Screen hasHeader>
      <Heading className="text-pv-title">약관 및 정책</Heading>
      <LegalLinks expanded />
    </Screen>
  );
}
