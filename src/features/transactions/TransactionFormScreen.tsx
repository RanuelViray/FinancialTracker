import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { AppIcon } from '@/components/AppIcon';
import { AppPage } from '@/components/AppPage';
import { EmptyState } from '@/components/EmptyState';
import { ModalHeader } from '@/components/ModalHeader';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { TransactionAmountField } from '@/features/transactions/TransactionAmountField';
import { focusTransactionAmount } from '@/features/transactions/focus-transaction-amount';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppFeedback } from '@/providers/app-feedback-provider';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { getAccounts } from '@/repositories/account-repository';
import { getTransactionById } from '@/repositories/transaction-repository';
import {
  createFinancialTransaction,
  editFinancialTransaction,
  validateTransactionDraft,
  type TransactionDraftErrors,
} from '@/services/transaction-service';
import {
  ACCOUNT_TYPE_LABELS,
  ADD_CATEGORIES,
  SUBTRACT_CATEGORIES,
  type Account,
  type FinancialTransactionDraft,
  type FinancialTransactionType,
  type TransactionHistoryRecord,
  type TransactionCategory,
} from '@/types/finance';
import { formatCentavos, parseMoneyToCentavos } from '@/utils/currency';
import { formatVisibleCentavos } from '@/utils/privacy';
import { getManilaDateKey, mergeDateTimeSelection } from '@/utils/transaction-date';
import { projectTransactionBalance } from '@/utils/transaction-preview';
import { runSubmissionOnce, type SubmissionLock } from '@/utils/submission';
import { canSubmitTransactionForm, isValidTransactionAmount } from '@/features/transactions/transaction-form-rules';

type TransactionFormScreenProps = {
  operation?: FinancialTransactionType;
  preselectedAccountId?: string;
  transactionId?: string;
};

const operationCopy: Record<
  FinancialTransactionType,
  { title: string; subtitle: string; action: string; tone: 'positive' | 'negative' | 'neutral' }
> = {
  ADD: {
    title: 'Add Money',
    subtitle: 'Record money received into an account.',
    action: 'Save money added',
    tone: 'positive',
  },
  SUBTRACT: {
    title: 'Subtract Money',
    subtitle: 'Record money spent from an account.',
    action: 'Save money spent',
    tone: 'negative',
  },
  TRANSFER: {
    title: 'Internal Transfer',
    subtitle: 'Move money between your own accounts.',
    action: 'Save transfer',
    tone: 'neutral',
  },
};

export function TransactionFormScreen({
  operation,
  preselectedAccountId,
  transactionId,
}: TransactionFormScreenProps) {
  const db = useSQLiteContext();
  const { colors, scheme } = useAppTheme();
  const { showSuccess } = useAppFeedback();
  const { preferences } = useAppPreferences();
  const [editingOperation, setEditingOperation] = useState<FinancialTransactionType | null>(
    operation ?? null,
  );
  const currentOperation = editingOperation ?? operation ?? 'ADD';
  const isEditing = transactionId !== undefined;
  const config = operationCopy[currentOperation];
  const pickerAccent =
    config.tone === 'positive'
      ? colors.positive
      : config.tone === 'negative'
        ? colors.negative
        : colors.primary;
  const submissionLock = useRef<SubmissionLock>({ current: false });
  const amountInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [existingTransaction, setExistingTransaction] = useState<TransactionHistoryRecord | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preselectedUnavailable, setPreselectedUnavailable] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<TransactionDraftErrors>({});
  const [amount, setAmount] = useState('');
  const [amountFocused, setAmountFocused] = useState(false);
  const [category, setCategory] = useState<TransactionCategory | null>(null);
  const [note, setNote] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => new Date());
  const [pickerMode, setPickerMode] = useState<'date' | 'time' | null>(null);
  const [revealBalances, setRevealBalances] = useState(false);
  const hideAmounts = preferences.hideBalances && !revealBalances;

  const loadAccounts = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (isCurrent()) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const [activeAccounts, existingTransaction] = await Promise.all([
          getAccounts(db),
          transactionId ? getTransactionById(db, transactionId) : Promise.resolve(null),
        ]);
        if (!isCurrent()) {
          return;
        }
        if (transactionId) {
          if (!existingTransaction) {
            throw new Error('This transaction could not be found.');
          }
          if (existingTransaction.type === 'OPENING_BALANCE') {
            throw new Error('Opening balance entries cannot be edited.');
          }
          if (existingTransaction.voidedAt) {
            throw new Error('Deleted transactions cannot be edited.');
          }
          if (
            !activeAccounts.some((account) => account.id === existingTransaction.accountId) ||
            (existingTransaction.relatedAccountId !== null &&
              !activeAccounts.some(
                (account) => account.id === existingTransaction.relatedAccountId,
              ))
          ) {
            throw new Error('Restore the archived account before editing this transaction.');
          }
          setEditingOperation(existingTransaction.type);
          setExistingTransaction(existingTransaction);
          setSelectedAccountId(existingTransaction.accountId);
          setDestinationAccountId(existingTransaction.relatedAccountId ?? '');
          setAmount(formatMoneyInput(existingTransaction.amountCentavos));
          setCategory(existingTransaction.category);
          setNote(existingTransaction.note ?? '');
          setOccurredAt(new Date(existingTransaction.occurredAt));
        }
        setAccounts(activeAccounts);
        if (!transactionId) {
          const preset = preselectedAccountId
            ? activeAccounts.find((account) => account.id === preselectedAccountId)
            : undefined;
          setPreselectedUnavailable(Boolean(preselectedAccountId && !preset));
          const selectedSource = preselectedAccountId ? preset : activeAccounts[0];
          setSelectedAccountId(selectedSource?.id ?? '');
          setDestinationAccountId((current) =>
            activeAccounts.some(
              (account) => account.id === current && account.id !== selectedSource?.id,
            )
              ? current
              : activeAccounts.find((account) => account.id !== selectedSource?.id)?.id ?? '',
          );
        }
      } catch (accountError) {
        if (isCurrent()) {
          setLoadError(
            accountError instanceof Error
              ? accountError.message
              : 'Unable to load active accounts from local storage.',
          );
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    },
    [db, preselectedAccountId, transactionId],
  );

  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      void loadAccounts(() => isFocused);
      return () => {
        isFocused = false;
      };
    }, [loadAccounts]),
  );

  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);
  const destinationAccount = accounts.find(
    (account) => account.id === destinationAccountId && account.id !== selectedAccountId,
  );
  const parsedAmount = parseMoneyToCentavos(amount);
  const formDraft: FinancialTransactionDraft = {
    type: currentOperation,
    accountId: selectedAccountId,
    relatedAccountId: currentOperation === 'TRANSFER' ? destinationAccountId : null,
    amountCentavos: parsedAmount,
    occurredAt,
    category: currentOperation === 'TRANSFER' ? null : category,
    note,
  };
  const backdated = getManilaDateKey(occurredAt) < getManilaDateKey(new Date());
  const submitLabel = saving
    ? 'Saving…'
    : isEditing
      ? 'Save changes'
      : parsedAmount && !hideAmounts
        ? `${currentOperation === 'ADD' ? 'Add' : currentOperation === 'SUBTRACT' ? 'Deduct' : 'Transfer'} ${formatCentavos(parsedAmount)}`
        : config.action;
  const saveDisabled = !canSubmitTransactionForm({
    operation: currentOperation,
    amount,
    sourceAccountId: selectedAccount?.id ?? '',
    destinationAccountId: destinationAccount?.id ?? '',
    saving,
  });
  const visibleAmountError = fieldErrors.amount ?? (
    amount.trim() && !isValidTransactionAmount(amount)
      ? parsedAmount === 0
        ? 'Enter an amount greater than zero.'
        : 'Enter a valid amount with up to two decimal places.'
      : undefined
  );

  function focusAmountInput() {
    focusTransactionAmount(
      () => scrollRef.current?.scrollTo({ y: 0, animated: true }),
      () => amountInputRef.current?.focus(),
    );
  }
  const categoryChoices =
    currentOperation === 'ADD'
      ? ADD_CATEGORIES
      : currentOperation === 'SUBTRACT'
        ? SUBTRACT_CATEGORIES
        : [];
  const affectedAccounts =
    currentOperation === 'TRANSFER'
      ? [selectedAccount, destinationAccount].filter((account): account is Account =>
          Boolean(account),
        )
      : selectedAccount
        ? [selectedAccount]
        : [];
  const minimumOpeningDate = getLatestOpeningDate(affectedAccounts);

  function clearFieldError(field: keyof TransactionDraftErrors) {
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function submitTransaction() {
    const draft: FinancialTransactionDraft = {
      type: currentOperation,
      accountId: selectedAccountId,
      relatedAccountId: currentOperation === 'TRANSFER' ? destinationAccountId : null,
      amountCentavos: parsedAmount,
      occurredAt,
      category: currentOperation === 'TRANSFER' ? null : category,
      note,
    };
    const errors = validateTransactionDraft(draft);
    if (parsedAmount === null && amount.trim()) {
      errors.amount =
        'Enter a positive amount with up to two decimal places within the supported limit.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    await runSubmissionOnce(submissionLock.current, async () => {
      setSaving(true);
      setError(null);
      try {
        if (transactionId) {
          await editFinancialTransaction(db, transactionId, draft);
        } else {
          await createFinancialTransaction(db, draft);
        }
        const message = isEditing
          ? 'Transaction updated.'
          : currentOperation === 'ADD'
            ? 'Money added.'
            : currentOperation === 'SUBTRACT'
              ? 'Expense recorded.'
              : 'Transfer completed.';
        setSaving(false);
        router.back();
        showSuccess(message);
      } catch (saveError) {
        setError(
          saveError instanceof Error
            ? saveError.message
            : 'Unable to save this transaction to local storage.',
        );
        setSaving(false);
      }
    });
  }

  return (
    <KeyboardAvoidingView
      style={styles.keyboard}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <AppPage
        scrollRef={scrollRef}
        topBar={
          <ModalHeader
            title={isEditing ? 'Edit transaction' : config.title}
            subtitle={
              isEditing
                ? `${config.title} · the transaction type cannot be changed.`
                : config.subtitle
            }
            closeLabel="Cancel"
            closeDisabled={saving}
          />
        }>

        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : loadError ? (
          <View style={styles.emptyState}>
            <FormError message={loadError} />
            <ActionButton
              label="Retry loading accounts"
              icon="info"
              comingSoon={false}
              onPress={() => void loadAccounts()}
            />
          </View>
        ) : currentOperation === 'TRANSFER' && accounts.length < 2 ? (
          <EmptyAccountsState
            transfer
            onAddAccount={() => router.push('/account/new')}
          />
        ) : accounts.length === 0 ? (
          <EmptyAccountsState onAddAccount={() => router.push('/account/new')} />
        ) : (
          <View style={styles.form}>
            {preselectedUnavailable ? (
              <FormError message="That account is archived or unavailable. Choose an active account instead." />
            ) : null}

            <FormField label="Amount (PHP)" error={visibleAmountError}>
              <TransactionAmountField
                ref={amountInputRef}
                value={amount}
                disabled={saving}
                error={Boolean(visibleAmountError)}
                focused={amountFocused}
                onBlur={() => setAmountFocused(false)}
                onChangeText={(value) => {
                  setAmount(value);
                  clearFieldError('amount');
                }}
                onFocus={() => setAmountFocused(true)}
                onRequestFocus={focusAmountInput}
              />
            </FormField>

            <AccountPicker
              label={currentOperation === 'ADD' ? 'Destination account' : 'Source account'}
              accounts={accounts}
              selectedAccountId={selectedAccountId}
              hideAmounts={hideAmounts}
              error={fieldErrors.account}
              onSelect={(id) => {
                setSelectedAccountId(id);
                if (id === destinationAccountId) {
                  setDestinationAccountId(
                    accounts.find((account) => account.id !== id)?.id ?? '',
                  );
                }
                setPreselectedUnavailable(false);
                clearFieldError('account');
              }}
            />

            {currentOperation === 'TRANSFER' ? (
              <>
                <View accessibilityLabel="Transfer from source to destination" style={styles.transferDirection}>
                  <AppIcon name="transfer" color={colors.transfer} size={18} />
                  <Text style={[styles.transferDirectionText, { color: colors.textSecondary }]}>Move to</Text>
                </View>
                <AccountPicker
                  label="Destination account"
                  accounts={accounts.filter((account) => account.id !== selectedAccountId)}
                  selectedAccountId={destinationAccountId}
                  hideAmounts={hideAmounts}
                  error={fieldErrors.destination}
                  onSelect={(id) => {
                    setDestinationAccountId(id);
                    clearFieldError('destination');
                  }}
                />
              </>
            ) : null}

            {currentOperation !== 'TRANSFER' ? (
              <ChoiceGroup label="Category (optional)" error={fieldErrors.category}>
                {categoryChoices.map((choice) => (
                  <ChoiceChip
                    key={choice}
                    label={choice}
                    selected={category === choice}
                    onPress={() => {
                      setCategory(category === choice ? null : choice);
                      clearFieldError('category');
                    }}
                  />
                ))}
              </ChoiceGroup>
            ) : null}

            <View style={styles.field}>
              <Text style={[styles.fieldLabel, { color: colors.text }]}>
                Transaction date and time
              </Text>
              <View style={styles.dateActions}>
                <DateAction
                  label="Date"
                  value={new Intl.DateTimeFormat('en-PH', {
                    timeZone: 'Asia/Manila',
                    dateStyle: 'medium',
                  }).format(occurredAt)}
                  onPress={() => setPickerMode('date')}
                />
                <DateAction
                  label="Time"
                  value={new Intl.DateTimeFormat('en-PH', {
                    timeZone: 'Asia/Manila',
                    timeStyle: 'short',
                  }).format(occurredAt)}
                  onPress={() => setPickerMode('time')}
                />
              </View>
              {backdated ? (
                <Text style={[styles.backdatedLabel, { color: colors.textSecondary }]}>Backdated · reports use this effective date</Text>
              ) : null}
              {pickerMode ? (
                <View style={styles.picker}>
                  <DateTimePicker
                    accentColor={pickerAccent}
                    is24Hour={false}
                    locale="en-PH"
                    maximumDate={new Date()}
                    minimumDate={minimumOpeningDate}
                    mode={pickerMode}
                    onDismiss={() => setPickerMode(null)}
                    onValueChange={(_event, selected) => {
                      setOccurredAt((current) =>
                        mergeDateTimeSelection(current, selected, pickerMode),
                      );
                      clearFieldError('occurredAt');
                      if (Platform.OS === 'android') {
                        setPickerMode(null);
                      }
                    }}
                    presentation={Platform.OS === 'android' ? 'dialog' : 'inline'}
                    themeVariant={scheme === 'dark' ? 'dark' : 'light'}
                    timeZoneName={Platform.OS === 'ios' ? 'Asia/Manila' : undefined}
                    value={occurredAt}
                  />
                  {Platform.OS !== 'android' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPickerMode(null)}
                      style={styles.pickerDone}>
                      <Text style={[styles.cancelLabel, { color: colors.primary }]}>Done</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {fieldErrors.occurredAt ? <FieldError message={fieldErrors.occurredAt} /> : null}
            </View>

            {currentOperation === 'TRANSFER' ? (
              <Text style={[styles.transferNote, { color: colors.textSecondary }]}>
                Internal transfers move funds between your accounts and do not change the overall
                balance.
              </Text>
            ) : null}

            {isEditing ? (
              <Text style={[styles.editNotice, { color: colors.textSecondary }]}>
                {existingTransaction?.type === 'TRANSFER'
                  ? `Original: ${existingTransaction.accountName ?? 'Account unavailable'} → ${existingTransaction.relatedAccountName ?? 'Account unavailable'}`
                  : `Original account: ${existingTransaction?.accountName ?? 'Account unavailable'}`}
                {` · ${formatVisibleCentavos(existingTransaction?.amountCentavos ?? 0, hideAmounts)}`}. Saving replaces the original transaction and recalculates affected histories.
              </Text>
            ) : null}
            {preferences.hideBalances ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: revealBalances }}
                    onPress={() => setRevealBalances((visible) => !visible)}
                    style={styles.visibilityToggle}>
                    <Text style={[styles.visibilityToggleText, { color: colors.primary }]}>
                      {revealBalances
                        ? 'Hide balances for this entry'
                        : 'Show balances for this entry'}
                    </Text>
                  </Pressable>
            ) : null}
                <TransactionPreview
                  operation={currentOperation}
                  amountCentavos={parsedAmount}
                  account={selectedAccount}
                  destinationAccount={destinationAccount}
                  hideAmounts={hideAmounts}
                  draft={formDraft}
                  existingTransaction={existingTransaction}
                  onAmountFocus={focusAmountInput}
                />

            <FormField label="Notes (optional)" error={fieldErrors.note}>
              <TextInput
                accessibilityLabel="Transaction notes"
                maxLength={500}
                multiline
                onChangeText={(value) => {
                  setNote(value);
                  clearFieldError('note');
                }}
                placeholder="Add a note"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.noteInput,
                  { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
                ]}
                textAlignVertical="top"
                value={note}
              />
            </FormField>

            {error ? <FormError message={error} /> : null}
            <ActionButton
              label={submitLabel}
              icon={
                currentOperation === 'ADD'
                  ? 'add'
                  : currentOperation === 'SUBTRACT'
                    ? 'remove'
                    : 'transfer'
              }
              emphasis
              tone={config.tone}
              mutedWhenDisabled
              comingSoon={false}
              disabled={saveDisabled}
              onPress={() => void submitTransaction()}
            />
          </View>
        )}
      </AppPage>
    </KeyboardAvoidingView>
  );
}

function getLatestOpeningDate(accounts: Account[]): Date | undefined {
  if (accounts.length === 0) {
    return undefined;
  }
  const latest = Math.max(...accounts.map((account) => new Date(account.createdAt).getTime()));
  return new Date(latest);
}

function formatMoneyInput(amountCentavos: number): string {
  const pesos = Math.floor(amountCentavos / 100);
  const centavos = (amountCentavos % 100).toString().padStart(2, '0');
  return `${pesos}.${centavos}`;
}

function EmptyAccountsState({
  transfer = false,
  onAddAccount,
}: {
  transfer?: boolean;
  onAddAccount: () => void;
}) {
  const { colors } = useAppTheme();
  const title = transfer ? 'Another active account is needed' : 'Add an account first';
  const description = transfer
    ? 'Transfers require two active accounts. Add another account to continue.'
    : 'Add an active account before recording financial activity.';

  return (
    <View style={styles.emptyState}>
      <EmptyState icon="accounts" title={title} description={description} />
      <ActionButton
        label="Add account"
        icon="add"
        emphasis
        comingSoon={false}
        onPress={onAddAccount}
      />
      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
        Existing accounts and balances are not changed by opening this form.
      </Text>
    </View>
  );
}

function AccountPicker({
  label,
  accounts,
  selectedAccountId,
  hideAmounts,
  error,
  onSelect,
}: {
  label: string;
  accounts: Account[];
  selectedAccountId: string;
  hideAmounts: boolean;
  error?: string;
  onSelect: (id: string) => void;
}) {
  const { colors } = useAppTheme();
  const [visible, setVisible] = useState(false);
  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedAccount?.name ?? 'Choose an account'}${hideAmounts ? ', balance hidden' : selectedAccount ? `, ${formatVisibleCentavos(selectedAccount.balanceCentavos, false)}` : ''}`}
        accessibilityHint="Opens active account choices"
        onPress={() => setVisible(true)}
        style={({ pressed }) => [
          styles.selectedAccount,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.negative : colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}>
        <View style={[styles.accountIcon, { backgroundColor: selectedAccount?.color ?? colors.mutedSurface }]}>
          <AppIcon name={selectedAccount?.icon ?? 'wallet'} color={colors.onPrimary} size={20} />
        </View>
        <View style={styles.accountChoiceContent}>
          <Text style={[styles.accountName, { color: colors.text }]} numberOfLines={2}>
            {selectedAccount?.name ?? 'Choose an account'}
          </Text>
          {selectedAccount ? (
            <Text style={[styles.accountBalance, { color: colors.textSecondary }]} numberOfLines={2}>
              {ACCOUNT_TYPE_LABELS[selectedAccount.accountType]} · {selectedAccount.accountType === 'PHYSICAL_CASH' ? 'Physical Cash' : selectedAccount.classification === 'CURRENT' ? 'Current' : 'Savings'} · {formatVisibleCentavos(selectedAccount.balanceCentavos, hideAmounts)}
            </Text>
          ) : null}
        </View>
        <AppIcon name="chevronDown" color={colors.textSecondary} size={20} />
      </Pressable>
      <Modal animationType="slide" onRequestClose={() => setVisible(false)} transparent={false} visible={visible}>
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.accountModal, { backgroundColor: colors.background }]}>
          <ModalHeader title={`Choose ${label.toLowerCase()}`} closeLabel="Cancel" onClose={() => setVisible(false)} />
          <FlatList
            contentContainerStyle={styles.accountModalList}
            data={accounts}
            keyExtractor={(account) => account.id}
            renderItem={({ item: account }) => {
              const selected = account.id === selectedAccountId;
              const balanceLabel = hideAmounts ? 'Balance hidden' : formatVisibleCentavos(account.balanceCentavos, false);
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityLabel={`${account.name}, ${ACCOUNT_TYPE_LABELS[account.accountType]}, ${account.accountType === 'PHYSICAL_CASH' ? 'Physical Cash' : account.classification === 'CURRENT' ? 'Current' : 'Savings'}, ${balanceLabel}`}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    onSelect(account.id);
                    setVisible(false);
                  }}
                  style={({ pressed }) => [styles.accountChoice, {
                    backgroundColor: selected ? colors.mutedSurface : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                    opacity: pressed ? 0.8 : 1,
                  }]}>
                  <View style={[styles.accountIcon, { backgroundColor: account.color }]}>
                    <AppIcon name={account.icon ?? 'wallet'} color={colors.onPrimary} size={20} />
                  </View>
                  <View style={styles.accountChoiceContent}>
                    <Text style={[styles.accountName, { color: colors.text }]}>{account.name}</Text>
                    <Text style={[styles.accountBalance, { color: colors.textSecondary }]}>
                      {ACCOUNT_TYPE_LABELS[account.accountType]} · {account.accountType === 'PHYSICAL_CASH' ? 'Physical Cash' : account.classification === 'CURRENT' ? 'Current' : 'Savings'}
                    </Text>
                    <Text style={[styles.accountBalance, { color: colors.textSecondary }]}>{balanceLabel}</Text>
                  </View>
                  {selected ? <AppIcon name="check" color={colors.primary} size={20} /> : null}
                </Pressable>
              );
            }}
            windowSize={5}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
          />
        </SafeAreaView>
      </Modal>
      {error ? <FieldError message={error} /> : null}
    </View>
  );
}

function TransactionPreview({
  operation,
  amountCentavos,
  account,
  destinationAccount,
  hideAmounts,
  draft,
  existingTransaction,
  onAmountFocus,
}: {
  operation: FinancialTransactionType;
  amountCentavos: number | null;
  account?: Account;
  destinationAccount?: Account;
  hideAmounts: boolean;
  draft: FinancialTransactionDraft;
  existingTransaction: TransactionHistoryRecord | null;
  onAmountFocus: () => void;
}) {
  const { colors } = useAppTheme();
  const hasAmount = amountCentavos !== null && amountCentavos > 0;
  const projected = (account?: Account) => {
    if (!account || !hasAmount) return account?.balanceCentavos ?? null;
    return projectTransactionBalance(account.balanceCentavos, account.id, draft, existingTransaction);
  };
  const sourceAfter = projected(account);
  const destinationAfter = projected(destinationAccount);
  const insufficient = (current?: number | null) => current !== null && current !== undefined && current < 0;

  return (
    <View
      style={[
        styles.preview,
        { backgroundColor: colors.mutedSurface, borderColor: colors.border },
      ]}>
      <Text style={[styles.previewTitle, { color: colors.text }]}>Balance preview</Text>
      {operation === 'TRANSFER' ? (
        <>
          <PreviewLine
            label={`Source · ${account?.name ?? 'Choose an account'}`}
            value={account ? formatVisibleCentavos(account.balanceCentavos, hideAmounts) : '—'}
            detail="Current balance"
          />
          <PreviewLine
            label="Transfer amount"
            value={hasAmount ? formatVisibleCentavos(amountCentavos, hideAmounts) : '—'}
            detail="Moved between your accounts"
          />
          {!hasAmount ? (
            <AmountEntryPrompt onPress={onAmountFocus} />
          ) : null}
          <PreviewLine
            label="Source after transfer"
            value={
              account && sourceAfter !== null ? formatVisibleCentavos(sourceAfter, hideAmounts) : account ? 'Exceeds supported limit' : '—'
            }
            detail="Balance after transfer"
          />
          <PreviewLine
            label={`Destination · ${destinationAccount?.name ?? 'Choose an account'}`}
            value={
              destinationAccount
                ? formatVisibleCentavos(destinationAccount.balanceCentavos, hideAmounts)
                : '—'
            }
            detail="Current balance"
          />
          <PreviewLine
            label="Destination after transfer"
            value={
              destinationAccount && destinationAfter !== null ? formatVisibleCentavos(destinationAfter, hideAmounts) : destinationAccount ? 'Exceeds supported limit' : '—'
            }
            detail="Balance after transfer"
          />
          <Text style={[styles.previewHint, { color: colors.textSecondary }]}>
            Overall balance change: {hideAmounts ? 'Hidden' : '₱0.00'}
          </Text>
          {insufficient(sourceAfter) ? <Text style={[styles.insufficient, { color: colors.negative }]}>Insufficient source balance. The transfer will be rejected if it breaks balance safeguards.</Text> : null}
        </>
      ) : (
        <>
          <PreviewLine
            label={account?.name ?? 'Selected account'}
            value={account ? formatVisibleCentavos(account.balanceCentavos, hideAmounts) : '—'}
            detail="Current balance"
          />
          <PreviewLine
            label={operation === 'ADD' ? 'Amount to add' : 'Amount to deduct'}
            value={hasAmount ? formatVisibleCentavos(amountCentavos, hideAmounts) : '—'}
            detail="This transaction"
          />
          {hasAmount ? (
            <PreviewLine
              label={operation === 'ADD' ? 'Balance after addition' : 'Balance after deduction'}
              value={
                account
                  ? sourceAfter === null ? 'Exceeds supported limit' : formatVisibleCentavos(sourceAfter, hideAmounts)
                  : '—'
              }
              detail={operation === 'ADD' ? 'After adding this amount' : 'After subtracting this amount'}
            />
          ) : (
            <AmountEntryPrompt onPress={onAmountFocus} />
          )}
        </>
      )}
      {operation !== 'TRANSFER' && insufficient(sourceAfter) ? (
        <Text style={[styles.insufficient, { color: colors.negative }]}>This would make the account balance negative. The transaction will be rejected if it violates financial safeguards.</Text>
      ) : null}
    </View>
  );
}

function AmountEntryPrompt({ onPress }: { onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.amountPromptGroup}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enter transaction amount"
        accessibilityHint="Opens the numeric keyboard and focuses the amount field"
        onPress={onPress}
        style={({ pressed }) => [
          styles.amountPromptButton,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.78 : 1,
          },
        ]}>
        <AppIcon name="edit" color={colors.accentText} size={18} />
        <Text adjustsFontSizeToFit minimumFontScale={0.9} style={[styles.amountPromptLabel, { color: colors.accentText }]}>
          Enter an amount
        </Text>
      </Pressable>
      <Text style={[styles.amountPromptHint, { color: colors.textSecondary }]}>
        The balance preview updates as you enter the amount.
      </Text>
    </View>
  );
}

function PreviewLine({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  const { colors } = useAppTheme();
  const amountText = (
    <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.previewAmount, { color: colors.text }]}>
      {value}
    </Text>
  );

  return (
    <View style={styles.previewLine}>
      <View style={styles.previewDescription}>
        <Text style={[styles.previewLabel, { color: colors.text }]} numberOfLines={2}>
          {label}
        </Text>
        <Text style={[styles.previewHint, { color: colors.textSecondary }]}>{detail}</Text>
      </View>
      {amountText}
    </View>
  );
}

function DateAction({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={[
        styles.dateButton,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <Text style={[styles.dateButtonLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.dateButtonValue, { color: colors.text }]}>{value}</Text>
    </Pressable>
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
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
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
  disabled: {
    opacity: 0.5,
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
  accountChoices: {
    gap: Spacing.xs,
  },
  selectedAccount: {
    minHeight: 64,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    padding: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  accountIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  accountModal: {
    flex: 1,
  },
  accountModalList: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  accountChoice: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  accountChoiceContent: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    ...Typography.bodyEmphasis,
  },
  accountBalance: {
    ...Typography.caption,
  },
  selectedText: {
    ...Typography.caption,
    fontWeight: '600',
  },
  choiceOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  choice: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceLabel: {
    ...Typography.caption,
    fontWeight: '600',
  },
  dateActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  dateButton: {
    minHeight: 56,
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    justifyContent: 'center',
    gap: 2,
  },
  dateButtonLabel: {
    ...Typography.caption,
  },
  dateButtonValue: {
    ...Typography.bodyEmphasis,
  },
  picker: {
    alignItems: 'center',
  },
  pickerDone: {
    minHeight: 44,
    alignSelf: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  transferNote: {
    ...Typography.caption,
  },
  transferDirection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingLeft: Spacing.md,
    minHeight: 24,
  },
  transferDirectionText: {
    ...Typography.caption,
  },
  backdatedLabel: {
    ...Typography.caption,
  },
  visibilityToggle: {
    minHeight: 40,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  visibilityToggleText: {
    ...Typography.bodyEmphasis,
  },
  editNotice: {
    ...Typography.caption,
    lineHeight: 18,
  },
  preview: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  previewTitle: {
    ...Typography.bodyEmphasis,
  },
  previewLine: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  previewDescription: {
    flex: 1,
    gap: 2,
  },
  previewLabel: {
    ...Typography.body,
  },
  previewHint: {
    ...Typography.caption,
  },
  amountPromptGroup: {
    gap: Spacing.xxs,
  },
  amountPromptButton: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  amountPromptLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  amountPromptHint: {
    ...Typography.caption,
  },
  previewAmount: {
    ...Typography.bodyEmphasis,
    maxWidth: '48%',
    flexShrink: 0,
  },
  insufficient: {
    ...Typography.caption,
  },
  noteInput: {
    minHeight: 84,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    padding: Spacing.md,
    ...Typography.body,
  },
  emptyState: {
    gap: Spacing.md,
  },
  helperText: {
    ...Typography.caption,
    textAlign: 'center',
  },
  fieldError: {
    ...Typography.caption,
  },
  formError: {
    ...Typography.body,
  },
});
