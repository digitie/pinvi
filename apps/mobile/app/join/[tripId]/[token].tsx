import { useLocalSearchParams } from 'expo-router';
import { InviteScreen } from '../../../components/InviteScreen';

export default function JoinScreen() {
  const { tripId, token } = useLocalSearchParams<{ tripId: string; token: string }>();
  return <InviteScreen link={{ tripId, token }} />;
}
