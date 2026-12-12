import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/AppIcon';
import { EmptyState } from '@/components/EmptyState';
import { ViraveBrandHeader } from '@/components/ViraveBrandHeader';
import { TransactionHistoryRow } from '@/components/TransactionHistoryRow';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { getPageHorizontalPadding } from '@/components/AppPage';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { getAccounts } from '@/repositories/account-repository';
import {
  getMonthlyFinancialSummary,
  getTransactionHistoryPage,
} from '@/repositories/transaction-repository';
import type {
  Account,
  MonthlyFinancialSummary,
  TransactionCategory,
  TransactionHistoryRecord,
  TransactionHistoryTypeFilter,
} from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';
import {
  formatManilaMonth,
  formatTransactionDate,
  getCurrentManilaMonth,
  getManilaDateKey,
  getManilaMonthRange,
  isFutureManilaMonth,
  shiftManilaMonth,
  type ManilaCalendarMonth,
} from '@/utils/transaction-date';

const PAGE_SIZE = 50;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const TYPE_FILTERS: { value: TransactionHistoryTypeFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ADD', label: 'Added' },
  { value: 'SUBTRACT', label: 'Deducted' },
  { value: 'TRANSFER', label: 'Transfers' },
  { value: 'OPENING_BALANCE', label: 'Opening balances' },
];
const CATEGORY_FILTERS: TransactionCategory[] = [
  'Salary',
  'Allowance',
  'Interest',
  'Gift',
  'Refund',
  'Food',
  'Transportation',
  'Bills',
  'Shopping',
  'Entertainment',
  'Health',
  'Education',
  'Other',
];

type HistorySection = {
  key: string;
  title: string;
  data: TransactionHistoryRecord[];
};

type HistoryScreenProps = {
  accountId?: string;
};

type AccountsLoadResult = {
  version: number;
  accounts: Account[];
  error: string | null;
};

type SummaryLoadResult = {
  key: string;
  summary: MonthlyFinancialSummary | null;
  error: string | null;
};

type PageLoadResult = {
  key: string;
  items: TransactionHistoryRecord[];
  hasMore: boolean;
  error: string | null;
};

function groupByManilaDate(transactions: TransactionHistoryRecord[]): HistorySection[] {
  const sections: HistorySection[] = [];
  const sectionByDate = new Map<string, HistorySection>();

  for (const transaction of transactions) {
    const key = getManilaDateKey(transaction.occurredAt);
    let section = sectionByDate.get(key);
    if (!section) {
      section = { key, title: formatTransactionDate(transaction.occurredAt), data: [] };
      sectionByDate.set(key, section);
      sections.push(section);
    }
    section.data.push(transaction);
  }
  return sections;
}

export function HistoryScreen({ accountId }: HistoryScreenProps) {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const horizontalPadding = getPageHorizontalPadding(width);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentManilaMonth);
  const [accountFilter, setAccountFilter] = useState<{
    routeAccountId?: string;
    value: string | null;
  }>({ routeAccountId: accountId, value: accountId ?? null });
  const [selectedType, setSelectedType] = useState<TransactionHistoryTypeFilter>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<TransactionCategory | null>(null);
  const [includeVoided, setIncludeVoided] = useState(false);
  const [accountsResult, setAccountsResult] = useState<AccountsLoadResult | null>(null);
  const [summaryResult, setSummaryResult] = useState<SummaryLoadResult | null>(null);
  const [pageResult, setPageResult] = useState<PageLoadResult | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loadingMoreKey, setLoadingMoreKey] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [monthPickerVisible, setMonthPickerVisible] = useState(false);
  const [monthPickerYear, setMonthPickerYear] = useState(selectedMonth.year);
  const [selectionModal, setSelectionModal] = useState<'account' | 'category' | null>(null);
  const requestVersion = useRef(0);
  const loadingMoreRef = useRef(false);
  const currentMonth = getCurrentManilaMonth();
  const monthRange = useMemo(
    () => getManilaMonthRange(selectedMonth.year, selectedMonth.month),
    [selectedMonth.month, selectedMonth.year],
  );
  const selectedAccountId =
    accountFilter.routeAccountId === accountId ? accountFilter.value : accountId ?? null;
  const accounts =
    accountsResult?.version === refreshVersion ? accountsResult.accounts : [];
  const accountError =
    accountsResult?.version === refreshVersion ? accountsResult.error : null;
  const accountsLoaded = accountsResult?.version === refreshVersion;
  const summaryKey = `${monthRange.startInclusive}|${monthRange.endExclusive}|${refreshVersion}`;
  const summary =
    summaryResult?.key === summaryKey ? summaryResult.summary : null;
  const summaryError = summaryResult?.key === summaryKey ? summaryResult.error : null;
  const loadingSummary = summaryResult?.key !== summaryKey;
  const listQueryKey = JSON.stringify([
    monthRange.startInclusive,
    monthRange.endExclusive,
    debouncedSearch,
    selectedType,
    selectedAccountId,
    selectedCategory,
    includeVoided,
    refreshVersion,
  ]);
  const currentPage = pageResult?.key === listQueryKey ? pageResult : null;
  const transactions = useMemo(() => currentPage?.items ?? [], [currentPage]);
  const hasMore = currentPage?.hasMore ?? false;
  const listError = currentPage?.error ?? null;
  const loadingTransactions = currentPage === null;
  const loadingMore = loadingMoreKey === listQueryKey;
  const nextOffset = transactions.length;
  const currentPeriodSelected =
    selectedMonth.year === currentMonth.year && selectedMonth.month === currentMonth.month;
  const selectedAccount = accounts.find(({ id }) => id === selectedAccountId);
  const hasActiveFilters =
    selectedType !== 'ALL' ||
    selectedAccountId !== null ||
    selectedCategory !== null ||
    includeVoided ||
    search.trim().length > 0;
  const sections = useMemo(() => groupByManilaDate(transactions), [transactions]);

  useFocusEffect(
    useCallback(() => {
      setRefreshVersion((version) => version + 1);
    }, []),
  );

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    let isCurrent = true;
    void getAccounts(db, true)
      .then((loadedAccounts) => {
        if (isCurrent) {
          setAccountsResult({ version: refreshVersion, accounts: loadedAccounts, error: null });
        }
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setAccountsResult({
            version: refreshVersion,
            accounts: [],
            error: error instanceof Error ? error.message : 'Account filters could not be loaded.',
          });
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [db, refreshVersion]);

  useEffect(() => {
    let isCurrent = true;
    void getMonthlyFinancialSummary(db, monthRange.startInclusive, monthRange.endExclusive)
      .then((loadedSummary) => {
        if (isCurrent) {
          setSummaryResult({ key: summaryKey, summary: loadedSummary, error: null });
        }
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setSummaryResult({
            key: summaryKey,
            summary: null,
            error: error instanceof Error ? error.message : 'Monthly totals could not be calculated.',
          });
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [db, monthRange, refreshVersion, summaryKey]);

  useEffect(() => {
    const version = requestVersion.current + 1;
    requestVersion.current = version;
    loadingMoreRef.current = false;

    void getTransactionHistoryPage(db, {
      ...monthRange,
      search: debouncedSearch,
      type: selectedType,
      accountId: selectedAccountId,
      category: selectedCategory,
      includeVoided,
      limit: PAGE_SIZE,
      offset: 0,
    })
      .then((page) => {
        if (version === requestVersion.current) {
          setPageResult({
            key: listQueryKey,
            items: page.items,
            hasMore: page.hasMore,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (version === requestVersion.current) {
          setPageResult({
            key: listQueryKey,
            items: [],
            hasMore: false,
            error:
              error instanceof Error ? error.message : 'Transaction history could not be loaded.',
          });
        }
      });

    return () => {
      if (requestVersion.current === version) {
        requestVersion.current += 1;
      }
    };
  }, [db, debouncedSearch, includeVoided, listQueryKey, monthRange, refreshVersion, selectedAccountId, selectedCategory, selectedType]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current || loadingTransactions) {
      return;
    }
    const version = requestVersion.current;
    const offset = nextOffset;
    loadingMoreRef.current = true;
    setLoadingMoreKey(listQueryKey);
    try {
      const page = await getTransactionHistoryPage(db, {
        ...monthRange,
        search: debouncedSearch,
        type: selectedType,
        accountId: selectedAccountId,
        category: selectedCategory,
        includeVoided,
        limit: PAGE_SIZE,
        offset,
      });
      if (version === requestVersion.current) {
        setPageResult((current) => {
          if (current?.key !== listQueryKey) {
            return current;
          }
          const currentIds = new Set(current.items.map(({ id }) => id));
          return {
            ...current,
            items: [
              ...current.items,
              ...page.items.filter(({ id }) => !currentIds.has(id)),
            ],
            hasMore: page.hasMore,
          };
        });
      }
    } catch (error) {
      if (version === requestVersion.current) {
        setPageResult((current) =>
          current?.key === listQueryKey
            ? {
                ...current,
                error:
                  error instanceof Error
                    ? error.message
                    : 'More transactions could not be loaded.',
              }
            : current,
        );
      }
    } finally {
      loadingMoreRef.current = false;
      if (version === requestVersion.current) {
        setLoadingMoreKey(null);
      }
    }
  }, [
    db,
    debouncedSearch,
    hasMore,
    includeVoided,
    listQueryKey,
    loadingTransactions,
    monthRange,
    nextOffset,
    selectedAccountId,
    selectedCategory,
    selectedType,
  ]);

  function clearFilters() {
    setSearch('');
    setSelectedType('ALL');
    setAccountFilter({ routeAccountId: accountId, value: null });
    setSelectedCategory(null);
    setIncludeVoided(false);
  }

  function selectTransaction(transaction: TransactionHistoryRecord) {
    router.push({
      pathname: '/transaction/[id]',
      params: { id: transaction.id },
    });
  }

  const listHeader = (
    <View style={styles.headerContent}>
      <ViraveBrandHeader />
      <View style={styles.screenHeading}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>History</Text>
        <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>
          Review and manage local transactions.
        </Text>
      </View>

      <View style={styles.monthControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => setSelectedMonth((month) => shiftManilaMonth(month, -1))}
          style={[styles.monthArrow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.monthArrowText, { color: colors.text }]}>‹</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Choose reporting month, ${formatManilaMonth(selectedMonth)}`}
          onPress={() => {
            setMonthPickerYear(selectedMonth.year);
            setMonthPickerVisible(true);
          }}
          style={[styles.monthSelector, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.monthTitle, { color: colors.text }]}>
            {formatManilaMonth(selectedMonth)}
          </Text>
          <Text style={[styles.monthHint, { color: colors.textSecondary }]}>Select month</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{
            disabled: isFutureManilaMonth(shiftManilaMonth(selectedMonth, 1)),
          }}
          disabled={isFutureManilaMonth(shiftManilaMonth(selectedMonth, 1))}
          onPress={() => setSelectedMonth((month) => shiftManilaMonth(month, 1))}
          style={[
            styles.monthArrow,
            {
              borderColor: colors.border,
              backgroundColor: colors.surface,
              opacity: isFutureManilaMonth(shiftManilaMonth(selectedMonth, 1)) ? 0.45 : 1,
            },
          ]}>
          <Text style={[styles.monthArrowText, { color: colors.text }]}>›</Text>
        </Pressable>
      </View>
      {!currentPeriodSelected ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedMonth(currentMonth)}
          style={styles.currentMonthButton}>
          <Text style={[styles.linkText, { color: colors.primary }]}>Go to this month</Text>
        </Pressable>
      ) : null}

      <View style={styles.summarySection}>
        <View style={styles.summaryHeading}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Monthly summary</Text>
          <Text style={[styles.periodCaption, { color: colors.textSecondary }]}>
            {currentPeriodSelected ? 'Month to date' : 'Full selected month'}
          </Text>
        </View>
        {loadingSummary ? (
          <ActivityIndicator color={colors.primary} />
        ) : summaryError ? (
          <InlineError message={summaryError} onRetry={() => setRefreshVersion((value) => value + 1)} />
        ) : summary ? (
          <View
            style={[
              styles.summaryPanel,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <SummaryLine label="Opening balance" amount={summary.openingBalanceCentavos} />
            <SummaryLine
              label="Money added"
              amount={summary.moneyAddedCentavos}
              color={colors.positive}
            />
            <SummaryLine
              label="Money deducted"
              amount={summary.moneyDeductedCentavos}
              color={colors.negative}
              prefix="−"
            />
            <SummaryLine
              label="Net movement"
              amount={summary.netMovementCentavos}
              color={
                summary.netMovementCentavos > 0
                  ? colors.positive
                  : summary.netMovementCentavos < 0
                    ? colors.negative
                    : colors.text
              }
              signed
            />
            <SummaryLine
              label="Internal transfers (counted once)"
              amount={summary.internalTransfersCentavos}
              color={colors.textSecondary}
            />
            {summary.initialBalancesIntroducedCentavos > 0 ? (
              <SummaryLine
                label="Initial balances introduced"
                amount={summary.initialBalancesIntroducedCentavos}
                color={colors.textSecondary}
              />
            ) : null}
            <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
            <SummaryLine
              label={currentPeriodSelected ? 'Month-to-date closing balance' : 'Closing balance'}
              amount={summary.closingBalanceCentavos}
              emphasis
            />
          </View>
        ) : null}
        <Text style={[styles.summaryNote, { color: colors.textSecondary }]}>
          Monthly closing balance includes preserved records from deleted accounts; active totals
          exclude their balances. Deletion is not recorded as income or expense.
        </Text>
      </View>

      <View style={styles.transactionsHeading}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Transactions</Text>
        <Text style={[styles.periodCaption, { color: colors.textSecondary }]}>
          {loadingTransactions ? 'Loading' : `${transactions.length}${hasMore ? '+' : ''} shown`}
        </Text>
      </View>

      <View
        style={[
          styles.searchWrap,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <AppIcon name="history" color={colors.textSecondary} size={18} />
        <TextInput
          accessibilityLabel="Search transactions"
          maxLength={200}
          onChangeText={setSearch}
          placeholder="Search account, category, note, or type"
          placeholderTextColor={colors.textSecondary}
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.text }]}
          value={search}
        />
        {search.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => setSearch('')}
            style={styles.clearSearch}>
            <Text style={[styles.clearSearchText, { color: colors.primary }]}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filterSection}>
        <View style={styles.filterControls}>
          <FilterControl
            label={selectedAccount ? selectedAccount.name : 'All accounts'}
            onPress={() => setSelectionModal('account')}
            selected={selectedAccountId !== null}
          />
          <FilterControl
            label={selectedCategory ?? 'All categories'}
            onPress={() => setSelectionModal('category')}
            selected={selectedCategory !== null}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: includeVoided }}
            onPress={() => setIncludeVoided((value) => !value)}
            style={[
              styles.filterChip,
              {
                borderColor: includeVoided ? colors.primary : colors.border,
                backgroundColor: includeVoided ? colors.mutedSurface : colors.surface,
              },
            ]}>
            <Text style={[styles.filterText, { color: includeVoided ? colors.primary : colors.text }]}>
              {includeVoided ? 'Deleted shown' : 'Show deleted'}
            </Text>
          </Pressable>
        </View>
        <View style={styles.typeFilterContainer}>
          {TYPE_FILTERS.map((filter) => (
            <Pressable
              key={filter.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: selectedType === filter.value }}
              onPress={() => setSelectedType(filter.value)}
              style={[
                styles.typeChip,
                {
                  borderColor: selectedType === filter.value ? colors.primary : colors.border,
                  backgroundColor:
                    selectedType === filter.value ? colors.mutedSurface : colors.surface,
                },
              ]}>
              <Text
                style={[
                  styles.typeChipText,
                  { color: selectedType === filter.value ? colors.primary : colors.textSecondary },
                ]}>
                {filter.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {hasActiveFilters ? (
          <Pressable
            accessibilityRole="button"
            onPress={clearFilters}
            style={styles.clearFilters}>
            <Text style={[styles.linkText, { color: colors.primary }]}>Clear filters</Text>
          </Pressable>
        ) : null}
        {accountsLoaded && selectedAccountId && !selectedAccount ? (
          <Text style={[styles.filterWarning, { color: colors.negative }]}>
            The selected account is no longer available.
          </Text>
        ) : null}
      </View>

      {listError ? (
        <InlineError message={listError} onRetry={() => setRefreshVersion((value) => value + 1)} />
      ) : null}
      {accountError ? (
        <InlineError
          message={accountError}
          onRetry={() => setRefreshVersion((value) => value + 1)}
        />
      ) : null}
    </View>
  );

  const modalOptions =
    selectionModal === 'account'
      ? [
          { value: null, label: 'All accounts' },
          ...accounts.map((account) => ({
            value: account.id,
            label: `${account.name}${account.isArchived ? ' · Archived' : ''}`,
          })),
        ]
      : [
          { value: null, label: 'All categories' },
          ...CATEGORY_FILTERS.map((category) => ({ value: category, label: category })),
        ];

  function selectModalOption(value: string | null) {
    if (selectionModal === 'account') {
      setAccountFilter({ routeAccountId: accountId, value });
    } else if (value === null) {
      setSelectedCategory(null);
    } else {
      const category = CATEGORY_FILTERS.find((item) => item === value);
      if (category) {
        setSelectedCategory(category);
      }
    }
    setSelectionModal(null);
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <SectionList<TransactionHistoryRecord, HistorySection>
        contentContainerStyle={[styles.listContent, { paddingHorizontal: horizontalPadding }]}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          loadingTransactions ? (
            <ActivityIndicator color={colors.primary} style={styles.emptyLoading} />
          ) : listError ? (
            <View />
          ) : (
            <EmptyState
              icon="history"
              title={
                hasActiveFilters || debouncedSearch
                  ? 'No matching transactions'
                  : 'No activity this month'
              }
              description={
                hasActiveFilters || debouncedSearch
                  ? 'Try changing your search or clearing one or more filters.'
                  : 'Opening balances and transactions will appear here for this period.'
              }
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.primary} style={styles.footerLoading} />
          ) : hasMore ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadMore()}
              style={styles.loadMoreButton}>
              <Text style={[styles.linkText, { color: colors.primary }]}>Load more</Text>
            </Pressable>
          ) : undefined
        }
        ListHeaderComponent={listHeader}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.45}
        renderItem={({ item }) => (
          <TransactionHistoryRow
            transaction={item}
            onPress={() => selectTransaction(item)}
          />
        )}
        renderSectionHeader={({ section }) => (
          <Text
            style={[
              styles.dateHeader,
              { backgroundColor: colors.background, color: colors.textSecondary },
            ]}>
            {section.title}
          </Text>
        )}
        sections={sections}
        stickySectionHeadersEnabled={false}
        windowSize={7}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
      />

      <MonthYearSelector
        currentMonth={currentMonth}
        onClose={() => setMonthPickerVisible(false)}
        onSelect={(month) => {
          setSelectedMonth(month);
          setMonthPickerVisible(false);
        }}
        year={monthPickerYear}
        setYear={setMonthPickerYear}
        selectedMonth={selectedMonth}
        visible={monthPickerVisible}
      />
      <SelectionModal
        onClose={() => setSelectionModal(null)}
        onSelect={selectModalOption}
        options={modalOptions}
        selectedValue={selectionModal === 'account' ? selectedAccountId : selectedCategory}
        title={selectionModal === 'account' ? 'Filter by account' : 'Filter by category'}
        visible={selectionModal !== null}
      />
    </SafeAreaView>
  );
}

function SummaryLine({
  label,
  amount,
  color,
  prefix,
  signed = false,
  emphasis = false,
}: {
  label: string;
  amount: number;
  color?: string;
  prefix?: string;
  signed?: boolean;
  emphasis?: boolean;
}) {
  const { colors } = useAppTheme();
  const { preferences } = useAppPreferences();
  const sign = prefix ?? (signed && amount > 0 ? '+' : '');
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${preferences.hideBalances ? 'amount hidden' : `${sign}${formatVisibleCentavos(amount, false)}`}`}
      style={styles.summaryLine}>
      <Text
        accessible={false}
        style={[
          emphasis ? styles.summaryLabelEmphasis : styles.summaryLabel,
          { color: emphasis ? colors.text : colors.textSecondary },
        ]}>
        {label}
      </Text>
      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        numberOfLines={1}
        accessible={false}
        style={[
          emphasis ? styles.summaryAmountEmphasis : styles.summaryAmount,
          { color: color ?? colors.text },
        ]}>
        {sign}
        {formatVisibleCentavos(amount, preferences.hideBalances)}
      </Text>
    </View>
  );
}

function FilterControl({
  label,
  onPress,
  selected,
}: {
  label: string;
  onPress: () => void;
  selected: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Choose ${label.toLowerCase()} filter`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.filterChip,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.mutedSurface : colors.surface,
        },
      ]}>
      <Text
        numberOfLines={1}
        style={[styles.filterText, { color: selected ? colors.primary : colors.text }]}>
        {label}
      </Text>
      <Text style={[styles.filterArrow, { color: colors.textSecondary }]}>⌄</Text>
    </Pressable>
  );
}

function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.errorWrap}>
      <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.negative }]}>
        {message}
      </Text>
      <Pressable accessibilityRole="button" onPress={onRetry}>
        <Text style={[styles.linkText, { color: colors.primary }]}>Retry</Text>
      </Pressable>
    </View>
  );
}

function MonthYearSelector({
  visible,
  selectedMonth,
  currentMonth,
  year,
  setYear,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedMonth: ManilaCalendarMonth;
  currentMonth: ManilaCalendarMonth;
  year: number;
  setYear: Dispatch<SetStateAction<number>>;
  onSelect: (month: ManilaCalendarMonth) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={visible}>
      <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close month selector"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.modalPanel, { backgroundColor: colors.surface }]}>
          <Text style={[styles.modalTitle, { color: colors.text }]}>Select month</Text>
          <View style={styles.yearSelector}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous year"
              disabled={year <= 1}
              onPress={() => setYear((value) => value - 1)}
              style={[styles.yearButton, { borderColor: colors.border }]}>
              <Text style={[styles.monthArrowText, { color: colors.text }]}>‹</Text>
            </Pressable>
            <Text style={[styles.yearText, { color: colors.text }]}>{year}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next year"
              disabled={year >= currentMonth.year}
              onPress={() => setYear((value) => value + 1)}
              style={[
                styles.yearButton,
                { borderColor: colors.border, opacity: year >= currentMonth.year ? 0.45 : 1 },
              ]}>
              <Text style={[styles.monthArrowText, { color: colors.text }]}>›</Text>
            </Pressable>
          </View>
          <View style={styles.monthGrid}>
            {MONTH_NAMES.map((monthName, index) => {
              const monthNumber = index + 1;
              const month = { year, month: monthNumber };
              const selected =
                selectedMonth.year === year && selectedMonth.month === monthNumber;
              const disabled =
                month.year > currentMonth.year ||
                (month.year === currentMonth.year && month.month > currentMonth.month);
              return (
                <Pressable
                  key={monthName}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => onSelect(month)}
                  style={[
                    styles.monthOption,
                    {
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                      opacity: disabled ? 0.4 : 1,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.monthOptionText,
                      { color: selected ? '#FFFFFF' : colors.text },
                    ]}>
                    {monthName.slice(0, 3)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.modalDone, { borderColor: colors.border }]}>
            <Text style={[styles.modalDoneText, { color: colors.primary }]}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function SelectionModal({
  visible,
  title,
  options,
  selectedValue,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { value: string | null; label: string }[];
  selectedValue: string | null;
  onSelect: (value: string | null) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={visible}>
      <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close filter options"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.modalPanel, { backgroundColor: colors.surface }]}>
          <Text style={[styles.modalTitle, { color: colors.text }]}>{title}</Text>
          <FlatList
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item, index) => `${item.value ?? 'all'}-${index}`}
            data={options}
            renderItem={({ item }) => {
              const selected = item.value === selectedValue;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => onSelect(item.value)}
                  style={[
                    styles.modalOption,
                    { borderBottomColor: colors.border },
                  ]}>
                  <Text style={[styles.modalOptionText, { color: colors.text }]}>{item.label}</Text>
                  {selected ? <AppIcon name="check" color={colors.primary} size={18} /> : null}
                </Pressable>
              );
            }}
            style={styles.modalOptionsList}
          />
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.modalDone, { borderColor: colors.border }]}>
            <Text style={[styles.modalDoneText, { color: colors.primary }]}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  listContent: {
    width: '100%',
    maxWidth: Dimensions.contentMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  headerContent: {
    gap: Spacing.md,
    paddingBottom: Spacing.md,
  },
  screenHeading: {
    gap: Spacing.xxs,
  },
  screenTitle: {
    ...Typography.sectionTitle,
  },
  screenSubtitle: {
    ...Typography.body,
  },
  monthControls: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.xs,
  },
  monthArrow: {
    width: 44,
    minHeight: 54,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthArrowText: {
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '400',
  },
  monthSelector: {
    flex: 1,
    minHeight: 54,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  monthTitle: {
    ...Typography.bodyEmphasis,
  },
  monthHint: {
    ...Typography.caption,
  },
  currentMonthButton: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    ...Typography.bodyEmphasis,
  },
  summarySection: {
    gap: Spacing.xs,
  },
  summaryHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
  },
  periodCaption: {
    ...Typography.caption,
  },
  summaryPanel: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
  },
  summaryLine: {
    minHeight: 42,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  summaryLabel: {
    ...Typography.body,
    flex: 1,
  },
  summaryAmount: {
    ...Typography.bodyEmphasis,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    maxWidth: '54%',
    textAlign: 'right',
  },
  summaryLabelEmphasis: {
    ...Typography.bodyEmphasis,
    flex: 1,
  },
  summaryAmountEmphasis: {
    ...Typography.bodyEmphasis,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    maxWidth: '54%',
    textAlign: 'right',
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
  },
  summaryNote: {
    ...Typography.caption,
    lineHeight: 18,
  },
  transactionsHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  searchWrap: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
  },
  searchInput: {
    ...Typography.body,
    flex: 1,
    minHeight: 46,
    paddingVertical: Spacing.xs,
  },
  clearSearch: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
  },
  clearSearchText: {
    ...Typography.caption,
    fontWeight: '600',
  },
  filterSection: {
    gap: Spacing.xs,
  },
  filterControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  filterChip: {
    minHeight: 44,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm,
  },
  filterText: {
    ...Typography.caption,
    maxWidth: 190,
  },
  filterArrow: {
    fontSize: 15,
  },
  typeFilterContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  typeChip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
  },
  typeChipText: {
    ...Typography.caption,
    fontWeight: '600',
  },
  clearFilters: {
    minHeight: 44,
    alignSelf: 'flex-end',
    justifyContent: 'center',
  },
  filterWarning: {
    ...Typography.caption,
  },
  dateHeader: {
    ...Typography.caption,
    fontWeight: '600',
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  emptyLoading: {
    paddingVertical: Spacing.xl,
  },
  footerLoading: {
    paddingVertical: Spacing.md,
  },
  loadMoreButton: {
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorWrap: {
    gap: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  errorText: {
    ...Typography.body,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalPanel: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '80%',
    alignSelf: 'center',
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  modalTitle: {
    ...Typography.sectionTitle,
  },
  yearSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  yearButton: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearText: {
    ...Typography.sectionTitle,
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  monthOption: {
    width: '31%',
    minHeight: 44,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthOptionText: {
    ...Typography.bodyEmphasis,
  },
  modalOptionsList: {
    maxHeight: 380,
  },
  modalOption: {
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  modalOptionText: {
    ...Typography.body,
    flex: 1,
  },
  modalDone: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalDoneText: {
    ...Typography.bodyEmphasis,
  },
});
