import { useLocalSearchParams } from 'expo-router';

import { AccountDetailsScreen } from '@/features/accounts/AccountDetailsScreen';

export default function AccountDetailsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AccountDetailsScreen accountId={id} />;
}
