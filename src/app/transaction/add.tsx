import { useLocalSearchParams } from 'expo-router';

import { TransactionFormScreen } from '@/features/transactions/TransactionFormScreen';

export default function AddMoneyRoute() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  return (
    <TransactionFormScreen
      operation="ADD"
      preselectedAccountId={typeof accountId === 'string' ? accountId : undefined}
    />
  );
}
