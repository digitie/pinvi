import { Redirect } from 'expo-router';
import { AccountCompletion } from '../../components/AccountCompletion';
import { Button, Heading, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';

export default function ProfileCompleteScreen() {
  const { user, logout } = useAuth();
  if (!user) return <Redirect href="/login" />;
  if (user.status !== 'pending_profile') return <Redirect href="/" />;
  return (
    <Screen>
      <Heading>계정 정보</Heading>
      <AccountCompletion key={user.user_id} user={user} />
      <Button label="로그아웃" variant="secondary" onPress={logout} />
    </Screen>
  );
}
