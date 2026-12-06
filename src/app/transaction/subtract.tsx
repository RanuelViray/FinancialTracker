import { useLocalSearchParams } from 'expo-router';

import { TransactionFormScreen } from '@/features/transactions/TransactionFormScreen';

export default function SubtractMoneyRoute() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  return (
    <TransactionFormScreen
      operation="SUBTRACT"
      preselectedAccountId={typeof accountId === 'string' ? accountId : undefined}
    />
  );
}
