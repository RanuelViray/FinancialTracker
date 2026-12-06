import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountListItem } from '@/components/AccountListItem';
import { ActionButton } from '@/components/ActionButton';
import { AppPage } from '@/components/AppPage';
import { EmptyState } from '@/components/EmptyState';
import { SectionHeading } from '@/components/SectionHeading';
import { Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useFinanceSnapshot } from '@/hooks/use-finance-snapshot';
import { restoreAccount } from '@/services/account-service';

export function AccountsScreen() {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { accounts, summary, loading, error, refresh } = useFinanceSnapshot(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const activeAccounts = accounts.filter((account) => !account.isArchived);
  const archivedAccounts = accounts.filter((account) => account.isArchived);

  async function handleRestore(accountId: string) {
    setActionError(null);
    try {
      await restoreAccount(db, accountId);
      refresh();
    } catch (restoreError) {
      setActionError(
        restoreError instanceof Error ? restoreError.message : 'Unable to restore this account.',
      );
    }
  }

  return (
    <AppPage title="Accounts" subtitle="Keep your cash, bank, and e-wallet accounts together.">
      <ActionButton
        label="Add account"
        icon="add"
        emphasis
        onPress={() => router.push('/account/new')}
      />

      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : error ? (
        <InlineError message={error} />
      ) : (
        <>
          <View style={styles.section}>
            <SectionHeading
              title="Active accounts"
              detail={`${summary.accountCount} ${summary.accountCount === 1 ? 'account' : 'accounts'}`}
            />
            {activeAccounts.length === 0 ? (
              <EmptyState
                icon="accounts"
                title="No active accounts"
                description="Create an account to see its current balance here."
              />
            ) : (
              <View style={styles.list}>
                {activeAccounts.map((account) => (
                  <AccountListItem
                    key={account.id}
                    account={account}
                    onPress={() =>
                      router.push({ pathname: '/account/[id]', params: { id: account.id } })
                    }
                  />
                ))}
              </View>
            )}
          </View>

          {archivedAccounts.length > 0 ? (
            <View style={styles.section}>
              <SectionHeading title="Archived accounts" detail={`${archivedAccounts.length}`} />
              <View style={styles.list}>
                {archivedAccounts.map((account) => (
                  <AccountListItem
                    key={account.id}
                    account={account}
                    onPress={() =>
                      router.push({ pathname: '/account/[id]', params: { id: account.id } })
                    }>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${account.name}`}
                      onPress={() => void handleRestore(account.id)}
                      style={[styles.restoreButton, { borderTopColor: colors.border }]}>
                      <Text style={[styles.restoreLabel, { color: colors.primary }]}>Restore</Text>
                    </Pressable>
                  </AccountListItem>
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}

      {actionError ? <InlineError message={actionError} /> : null}
    </AppPage>
  );
}

function InlineError({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.md,
  },
  list: {
    gap: Spacing.sm,
  },
  restoreButton: {
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
  },
  restoreLabel: {
    ...Typography.bodyEmphasis,
  },
  error: {
    ...Typography.body,
  },
});
