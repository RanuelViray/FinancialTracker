import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ActionButton } from '@/components/ActionButton';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { AppPage } from '@/components/AppPage';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { getAccount } from '@/repositories/account-repository';
import { createAccount, editAccount, validateAccountDraft } from '@/services/account-service';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  type Account,
  type AccountClassification,
  type AccountDraft,
  type AccountIcon,
} from '@/types/finance';
import { parseMoneyToCentavos } from '@/utils/currency';
import { formatVisibleCentavos } from '@/utils/privacy';
import { runSubmissionOnce, type SubmissionLock } from '@/utils/submission';

const classifications: AccountClassification[] = ['CURRENT', 'SAVINGS'];
const accountColors = ['#14532D', '#15803D', '#2563EB', '#7C3AED', '#C2410C', '#475569'];
const accountIcons: { value: AccountIcon | null; label: string; icon: AppIconName }[] = [
  { value: 'wallet', label: 'Wallet', icon: 'wallet' },
  { value: 'bank', label: 'Bank', icon: 'accounts' },
  { value: 'cash', label: 'Cash', icon: 'wallet' },
  { value: 'card', label: 'Card', icon: 'accounts' },
];

type AccountFormScreenProps = {
  accountId?: string;
};

export function AccountFormScreen({ accountId }: AccountFormScreenProps) {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { preferences } = useAppPreferences();
  const isEditing = accountId !== undefined;
  const submissionLock = useRef<SubmissionLock>({ current: false });
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<(typeof ACCOUNT_TYPES)[number] | null>(null);
  const [classification, setClassification] = useState<AccountClassification | null>(null);
  const [initialBalance, setInitialBalance] = useState('0.00');
  const [color, setColor] = useState(accountColors[0]);
  const [icon, setIcon] = useState<AccountIcon | null>('wallet');

  useEffect(() => {
    if (!accountId) {
      return;
    }

    let active = true;
    void getAccount(db, accountId)
      .then((loadedAccount) => {
        if (!active) {
          return;
        }
        if (!loadedAccount) {
          setError('This account could not be found.');
          return;
        }
        setAccount(loadedAccount);
        setName(loadedAccount.name);
        setAccountType(loadedAccount.accountType);
        setClassification(loadedAccount.classification);
        setColor(loadedAccount.color);
        setIcon(loadedAccount.icon);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load account details from local storage.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [accountId, db]);

  async function saveAccount() {
    if (saving || submissionLock.current.current) {
      return;
    }

    const parsedBalance = isEditing ? undefined : parseMoneyToCentavos(initialBalance);
    const draft: AccountDraft = {
      name,
      accountType,
      classification,
      initialBalanceCentavos: parsedBalance,
      color,
      icon,
    };
    const errors = validateAccountDraft(draft, !isEditing);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    await runSubmissionOnce(submissionLock.current, async () => {
      setSaving(true);
      setError(null);
      try {
        if (accountId) {
          await editAccount(db, accountId, draft);
        } else {
          await createAccount(db, draft);
        }
        router.back();
      } catch (saveError) {
        setError(
          saveError instanceof Error
            ? saveError.message
            : 'Unable to save this account to local storage.',
        );
      } finally {
        setSaving(false);
      }
    });
  }

  return (
    <KeyboardAvoidingView
      style={styles.keyboard}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppPage
        title={isEditing ? 'Edit account' : 'Add account'}
        subtitle={
          isEditing
            ? 'Update account details without changing its ledger balance.'
            : 'Add an account to see its balance in your overview.'}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.cancel}>
          <Text style={[styles.cancelLabel, { color: colors.primary }]}>Cancel</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : error && isEditing && !account ? (
          <FormError message={error} />
        ) : (
          <View style={styles.form}>
            <FormField label="Account name" error={fieldErrors.name}>
              <TextInput
                accessibilityLabel="Account name"
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={80}
                onChangeText={setName}
                placeholder="e.g. GCash or Physical Cash"
                placeholderTextColor={colors.textSecondary}
                returnKeyType="done"
                style={[
                  styles.input,
                  { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
                ]}
                value={name}
              />
            </FormField>

            <ChoiceGroup label="Account type" error={fieldErrors.accountType}>
              {ACCOUNT_TYPES.map((type) => (
                <ChoiceChip
                  key={type}
                  label={ACCOUNT_TYPE_LABELS[type]}
                  selected={accountType === type}
                  onPress={() => setAccountType(type)}
                />
              ))}
            </ChoiceGroup>

            <ChoiceGroup label="Classification" error={fieldErrors.classification}>
              {classifications.map((value) => (
                <ChoiceChip
                  key={value}
                  label={value === 'CURRENT' ? 'Current' : 'Savings'}
                  selected={classification === value}
                  onPress={() => setClassification(value)}
                />
              ))}
            </ChoiceGroup>

            {isEditing ? (
              <View
                style={[
                  styles.ledgerNote,
                  { backgroundColor: colors.mutedSurface, borderColor: colors.border },
                ]}>
                <Text style={[styles.ledgerTitle, { color: colors.text }]}>Ledger balance</Text>
                <Text style={[styles.ledgerBody, { color: colors.textSecondary }]}>
                  {account
                    ? formatVisibleCentavos(account.balanceCentavos, preferences.hideBalances)
                    : 'Loading'}
                  {' · '}Balances come from account history and cannot be changed here.
                </Text>
              </View>
            ) : (
              <FormField label="Initial balance (PHP)" error={fieldErrors.initialBalance}>
                <View
                  style={[
                    styles.moneyInputWrap,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}>
                  <Text style={[styles.currencyPrefix, { color: colors.textSecondary }]}>₱</Text>
                  <TextInput
                    accessibilityLabel="Initial balance in Philippine pesos"
                    keyboardType="decimal-pad"
                    onChangeText={setInitialBalance}
                    placeholder="0.00"
                    placeholderTextColor={colors.textSecondary}
                    style={[styles.moneyInput, { color: colors.text }]}
                    value={initialBalance}
                  />
                </View>
              </FormField>
            )}

            <View style={styles.pickerSection}>
              <Text style={[styles.fieldLabel, { color: colors.text }]}>Account color</Text>
              <View style={styles.colorOptions}>
                {accountColors.map((option) => (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityLabel={`Account color ${option}`}
                    accessibilityState={{ selected: color === option }}
                    onPress={() => setColor(option)}
                    style={[
                      styles.colorOption,
                      { backgroundColor: option },
                      color === option && { borderColor: colors.text, borderWidth: 3 },
                    ]}
                  />
                ))}
              </View>
              {fieldErrors.color ? <FieldError message={fieldErrors.color} /> : null}
            </View>

            <ChoiceGroup label="Icon (optional)" error={fieldErrors.icon}>
              <ChoiceChip
                label="None"
                selected={icon === null}
                onPress={() => setIcon(null)}
              />
              {accountIcons.map((option) => (
                <ChoiceChip
                  key={option.value}
                  label={option.label}
                  selected={icon === option.value}
                  onPress={() => setIcon(option.value)}
                  icon={option.icon}
                />
              ))}
            </ChoiceGroup>

            {error ? <FormError message={error} /> : null}
            <ActionButton
              label={saving ? 'Saving…' : isEditing ? 'Save changes' : 'Save account'}
              icon={isEditing ? 'info' : 'add'}
              emphasis
              comingSoon={false}
              onPress={() => void saveAccount()}
            />
          </View>
        )}
      </AppPage>
    </KeyboardAvoidingView>
  );
}

function FormField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
      {children}
      {error ? <FieldError message={error} /> : null}
    </View>
  );
}

function ChoiceGroup({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.choiceOptions}>{children}</View>
      {error ? <FieldError message={error} /> : null}
    </View>
  );
}

function ChoiceChip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: AppIconName;
}) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choice,
        {
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
        },
      ]}>
      {icon ? <AppIcon name={icon} color={selected ? '#FFFFFF' : colors.textSecondary} size={16} /> : null}
      <Text style={[styles.choiceLabel, { color: selected ? '#FFFFFF' : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function FieldError({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <Text accessibilityRole="alert" style={[styles.fieldError, { color: colors.negative }]}>
      {message}
    </Text>
  );
}

function FormError({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <Text accessibilityRole="alert" style={[styles.formError, { color: colors.negative }]}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  cancel: {
    alignSelf: 'flex-start',
    minHeight: 40,
    justifyContent: 'center',
  },
  cancelLabel: {
    ...Typography.bodyEmphasis,
  },
  form: {
    gap: Spacing.lg,
  },
  field: {
    gap: Spacing.xs,
  },
  fieldLabel: {
    ...Typography.bodyEmphasis,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
  },
  moneyInputWrap: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  currencyPrefix: {
    fontSize: 26,
    fontWeight: '600',
  },
  moneyInput: {
    flex: 1,
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    paddingVertical: Spacing.xs,
  },
  choiceOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  choice: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  choiceLabel: {
    ...Typography.caption,
    fontWeight: '600',
  },
  pickerSection: {
    gap: Spacing.xs,
  },
  colorOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  colorOption: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.pill,
    borderColor: 'transparent',
  },
  ledgerNote: {
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    padding: Spacing.md,
    gap: Spacing.xxs,
  },
  ledgerTitle: {
    ...Typography.bodyEmphasis,
  },
  ledgerBody: {
    ...Typography.caption,
  },
  fieldError: {
    ...Typography.caption,
  },
  formError: {
    ...Typography.body,
  },
});
