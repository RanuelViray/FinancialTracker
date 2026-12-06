import { useLocalSearchParams } from 'expo-router';

import { TransactionFormScreen } from '@/features/transactions/TransactionFormScreen';

export default function InternalTransferRoute() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  return (
    <TransactionFormScreen
      operation="TRANSFER"
      preselectedAccountId={typeof accountId === 'string' ? accountId : undefined}
    />
  );
}
