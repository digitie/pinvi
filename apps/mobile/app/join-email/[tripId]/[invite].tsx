import { useLocalSearchParams } from 'expo-router';
import { InviteScreen } from '../../../components/InviteScreen';

export default function EmailInviteScreen() {
  const { tripId, invite } = useLocalSearchParams<{ tripId: string; invite: string }>();
  return <InviteScreen link={{ tripId, invite }} />;
}
