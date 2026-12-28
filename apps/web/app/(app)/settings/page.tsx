import { AccountMenu } from '@/components/app/AccountMenu';

export default function MyAccountPage() {
  return (
    <div className="mx-auto w-full max-w-xl">
      <AccountMenu path="/settings" />
    </div>
  );
}
