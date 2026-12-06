import { useLocalSearchParams } from 'expo-router';

import { TransactionDetailsScreen } from '@/features/history/TransactionDetailsScreen';

export default function TransactionDetailsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TransactionDetailsScreen transactionId={id} />;
}
