import { Redirect, useLocalSearchParams } from 'expo-router';
import { MissingInvite } from '../../../components/InviteScreen';
import { Loading } from '../../../components/ui';
import { useAuth } from '../../../lib/auth';
import { invitePath } from '../../../lib/invites';

export default function JoinResumeScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const { status, pendingInvite } = useAuth();
  if (status === 'loading') return <Loading />;
  if (pendingInvite && pendingInvite.tripId === tripId)
    return <Redirect href={invitePath(pendingInvite)} />;
  return <MissingInvite />;
}
