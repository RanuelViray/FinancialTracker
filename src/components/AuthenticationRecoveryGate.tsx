import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ViraveWordmark } from '@/components/ViraveWordmark';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { DATABASE_NAME, initializeDatabase } from '@/database/migrations';
import { useAppTheme } from '@/hooks/use-app-theme';
import { inspectEncryptedFinancialBackup, restoreFinancialData } from '@/services/financial-backup';
import {
  preparePinReconfigurationAfterBackupRestore,
  createLocalPin,
} from '@/services/local-pin';
import { resetLocalApplicationAfterExplicitConfirmation } from '@/services/application-recovery';
import type { ValidatedFinancialBackup } from '@/services/financial-backup';

const MAX_BACKUP_SIZE_BYTES = 50 * 1024 * 1024;

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function RecoveryButton({
  label,
  onPress,
  disabled = false,
  destructive = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: destructive ? colors.negative : colors.primary,
          opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
        },
      ]}>
      <Text style={[styles.buttonText, { color: destructive ? colors.onNegative : colors.onPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function AuthenticationRecoveryGate({
  reason,
  onRetry,
  onComplete,
}: {
  reason: string;
  onRetry: () => void;
  onComplete: () => void;
}) {
  const { colors } = useAppTheme();
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (restoreOpen) {
    return (
      <RecoveryBackupRestore
        onCancel={() => setRestoreOpen(false)}
        onComplete={onComplete}
      />
    );
  }

  async function resetLocalData() {
    if (deleteConfirmation !== 'DELETE' || busy) return;
    setBusy(true);
    setError(null);
    try {
      await resetLocalApplicationAfterExplicitConfirmation();
      onComplete();
    } catch (resetError) {
      setError(messageOf(resetError, 'Local recovery could not be completed. Access remains blocked.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView
      accessibilityViewIsModal
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <ViraveWordmark fontSize={30} lineHeight={38} />
        <Text style={[styles.title, { color: colors.text }]}>Security needs attention</Text>
        <Text accessibilityRole="alert" style={[styles.body, { color: colors.textSecondary }]}>
          Virave could not verify this installation&apos;s PIN state. No balances or transaction
          records are available on this screen. {reason}
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Retry if secure storage is temporarily unavailable. You can restore a valid encrypted
          backup by entering its separate passphrase. Restoring replaces the local financial data;
          the previous database is never displayed or used to authorize the backup.
        </Text>
        <RecoveryButton label="Retry secure storage" onPress={onRetry} disabled={busy} />
        <RecoveryButton
          label="Restore encrypted backup"
          onPress={() => setRestoreOpen(true)}
          disabled={busy}
        />
        <View style={styles.destructivePanel}>
          <Text style={[styles.label, { color: colors.text }]}>Erase local data and start over</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            This permanently deletes the local database and PIN credentials. Restore a backup above
            if you need its records. Type DELETE to confirm this full reset.
          </Text>
          <TextInput
            accessibilityLabel="Type DELETE to confirm full local reset"
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
            onChangeText={(value) => setDeleteConfirmation(value.toUpperCase())}
            placeholder="DELETE"
            placeholderTextColor={colors.textTertiary}
            style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
            value={deleteConfirmation}
          />
          <RecoveryButton
            label={busy ? 'Resetting local data…' : 'Erase local data'}
            onPress={() => void resetLocalData()}
            disabled={deleteConfirmation !== 'DELETE' || busy}
            destructive
          />
        </View>
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function RecoveryBackupRestore({
  onCancel,
  onComplete,
}: {
  onCancel: () => void;
  onComplete: () => void;
}) {
  const { colors } = useAppTheme();
  const [serialized, setSerialized] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [backup, setBackup] = useState<ValidatedFinancialBackup | null>(null);
  const [replaceConfirmation, setReplaceConfirmation] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinConfirmation, setPinConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function selectFile() {
    setError(null);
    try {
      const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) throw new Error('No backup file was selected.');
      const file = new File(asset.uri);
      let text: string;
      try {
        if (file.size !== null && file.size > MAX_BACKUP_SIZE_BYTES) {
          throw new Error('This backup exceeds the 50 MB size limit.');
        }
        text = await file.text();
      } finally {
        if (file.exists) file.delete();
      }
      if (text.length > MAX_BACKUP_SIZE_BYTES) throw new Error('This backup exceeds the 50 MB size limit.');
      setSerialized(text);
      setFileName(asset.name ?? 'Encrypted backup');
      setBackup(null);
      setPassword('');
    } catch (pickerError) {
      setError(messageOf(pickerError, 'The selected backup could not be read.'));
    }
  }

  async function verifyBackup() {
    if (!serialized) {
      setError('Select an encrypted backup first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const validated = await inspectEncryptedFinancialBackup(serialized, password);
      setBackup(validated);
      setSerialized(null);
      setPassword('');
    } catch (verifyError) {
      setError(messageOf(verifyError, 'The backup could not be validated.'));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  async function restoreBackup() {
    if (!backup || replaceConfirmation !== 'REPLACE' || !/^\d{6}$/.test(newPin) || newPin !== pinConfirmation) {
      setError('Verify the backup, type REPLACE, and enter matching six-digit PIN values.');
      return;
    }
    setBusy(true);
    setError(null);
    let db: SQLite.SQLiteDatabase | null = null;
    let completed = false;
    try {
      // The existing protected database is only opened for atomic replacement. No query or
      // display of its financial records is performed in this recovery flow.
      db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await initializeDatabase(db);
      await restoreFinancialData(db, backup);
      await preparePinReconfigurationAfterBackupRestore();
      await createLocalPin(newPin);
      completed = true;
    } catch (restoreError) {
      setError(messageOf(restoreError, 'Recovery failed. Local records remain inaccessible.'));
    } finally {
      setNewPin('');
      setPinConfirmation('');
      setPassword('');
      if (db) {
        try {
          await db.closeAsync();
        } catch {
          // A close failure does not make the recovered database visible; startup stays gated.
        }
      }
      setBusy(false);
      if (completed) onComplete();
    }
  }

  return (
    <SafeAreaView
      accessibilityViewIsModal
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ViraveWordmark fontSize={28} lineHeight={36} />
        <Text style={[styles.title, { color: colors.text }]}>Restore encrypted backup</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          The backup passphrase authorizes only the selected backup. The current local database
          remains hidden and will be replaced only after you type REPLACE and choose a new app PIN.
        </Text>
        {!backup ? (
          <>
            <RecoveryButton label={fileName ? `Choose another backup · ${fileName}` : 'Choose backup file'} onPress={() => void selectFile()} disabled={busy} />
            {serialized ? (
              <>
                <TextInput
                  accessibilityLabel="Encrypted backup passphrase"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  onChangeText={setPassword}
                  placeholder="Backup passphrase"
                  placeholderTextColor={colors.textTertiary}
                  secureTextEntry
                  style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
                  value={password}
                />
                <RecoveryButton label={busy ? 'Verifying backup…' : 'Verify backup'} onPress={() => void verifyBackup()} disabled={busy || password.length < 12} />
              </>
            ) : null}
          </>
        ) : (
          <>
            <View style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.text }]}>{fileName}</Text>
              <Text style={[styles.body, { color: colors.textSecondary }]}>
                Verified backup: {backup.preview.accounts} accounts, {backup.preview.transactions} transactions, {backup.preview.revisions} revisions.
              </Text>
              <Text style={[styles.body, { color: colors.textSecondary }]}>
                This preview comes only from the encrypted backup; it does not read or display prior local records.
              </Text>
            </View>
            <Text style={[styles.label, { color: colors.text }]}>Type REPLACE to overwrite local data</Text>
            <TextInput
              accessibilityLabel="Type REPLACE to overwrite protected local data"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!busy}
              onChangeText={(value) => setReplaceConfirmation(value.toUpperCase())}
              placeholder="REPLACE"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
              value={replaceConfirmation}
            />
            <Text style={[styles.label, { color: colors.text }]}>Set a new six-digit app PIN</Text>
            <TextInput
              accessibilityLabel="New six-digit app PIN"
              editable={!busy}
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setNewPin}
              placeholder="New PIN"
              placeholderTextColor={colors.textTertiary}
              secureTextEntry
              style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
              value={newPin}
            />
            <TextInput
              accessibilityLabel="Confirm new six-digit app PIN"
              editable={!busy}
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setPinConfirmation}
              placeholder="Confirm new PIN"
              placeholderTextColor={colors.textTertiary}
              secureTextEntry
              style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
              value={pinConfirmation}
            />
            <RecoveryButton label={busy ? 'Restoring backup…' : 'Replace data and set PIN'} onPress={() => void restoreBackup()} disabled={busy || replaceConfirmation !== 'REPLACE' || !/^\d{6}$/.test(newPin) || newPin !== pinConfirmation} destructive />
          </>
        )}
        {busy ? <ActivityIndicator accessibilityLabel="Recovery in progress" color={colors.primary} /> : null}
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>{error}</Text> : null}
        <RecoveryButton label="Back to recovery options" onPress={onCancel} disabled={busy} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  title: { ...Typography.pageTitle, textAlign: 'center' },
  body: { ...Typography.body },
  label: { ...Typography.caption, fontWeight: '700' },
  input: {
    minHeight: Dimensions.inputHeight,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
  },
  button: {
    minHeight: Dimensions.touchTarget,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  buttonText: { ...Typography.bodyEmphasis, textAlign: 'center' },
  destructivePanel: { gap: Spacing.sm, paddingTop: Spacing.md },
  preview: { borderWidth: 1, borderRadius: BorderRadius.medium, padding: Spacing.md, gap: Spacing.xs },
  error: { ...Typography.caption, textAlign: 'center' },
});
