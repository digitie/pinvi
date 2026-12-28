import { Redirect, Stack } from 'expo-router';
import { AccountCompletion } from '../../components/AccountCompletion';
import { PublicScreen } from '../../components/PublicScreen';
import { useAuth } from '../../lib/auth';

export default function ProfileCompleteScreen() {
  const { user } = useAuth();
  if (user?.status !== 'pending_profile') return <Redirect href="/profile" />;
  return (
    <PublicScreen plain compact hasHeader>
      <Stack.Screen options={{ title: 'Pinvi' }} />
      <AccountCompletion key={user.user_id} user={user} standalone />
    </PublicScreen>
  );
}
