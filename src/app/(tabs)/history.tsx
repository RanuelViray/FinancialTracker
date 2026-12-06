import { useLocalSearchParams } from 'expo-router';

import { HistoryScreen } from '@/features/history/HistoryScreen';

export default function HistoryRoute() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  return <HistoryScreen accountId={accountId} />;
}
