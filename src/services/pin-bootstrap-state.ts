export type PersistedPinState =
  | 'disabled'
  | 'enabled'
  | 'setup-in-progress'
  | 'removal-in-progress'
  | 'corrupt';

export type PinCredentialState = 'present' | 'missing' | 'corrupt';

export type PinBootstrapDecision = 'fresh-no-pin' | 'no-pin' | 'pin-required' | 'recovery-required';

export function canCommitPinAuthentication(
  attemptLifecycleGeneration: number,
  currentLifecycleGeneration: number,
  applicationIsActive: boolean,
): boolean {
  return attemptLifecycleGeneration === currentLifecycleGeneration && applicationIsActive;
}

export function mayMountFinancialScreens(
  decision: PinBootstrapDecision | null,
  authenticated: boolean,
): boolean {
  return authenticated && (decision === 'no-pin' || decision === 'pin-required');
}

export function resolvePinBootstrapDecision(input: {
  databaseFilesExist: boolean;
  persistedState: PersistedPinState | null;
  credentialState: PinCredentialState;
}): PinBootstrapDecision {
  const { databaseFilesExist, persistedState, credentialState } = input;

  if (persistedState === 'corrupt' || credentialState === 'corrupt') {
    return 'recovery-required';
  }

  if (
    !databaseFilesExist &&
    (credentialState === 'present' ||
      persistedState === 'enabled' ||
      persistedState === 'setup-in-progress' ||
      persistedState === 'removal-in-progress')
  ) {
    return 'recovery-required';
  }

  if (persistedState === 'disabled') {
    if (credentialState === 'present') {
      return 'pin-required';
    }
    return 'no-pin';
  }

  if (persistedState === 'enabled') {
    return credentialState === 'present' ? 'pin-required' : 'recovery-required';
  }

  if (persistedState === 'setup-in-progress' || persistedState === 'removal-in-progress') {
    return credentialState === 'present' ? 'pin-required' : 'recovery-required';
  }

  if (credentialState === 'present') {
    return databaseFilesExist ? 'pin-required' : 'recovery-required';
  }

  return databaseFilesExist ? 'recovery-required' : 'fresh-no-pin';
}
