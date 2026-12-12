import {
  canCommitPinAuthentication,
  mayMountFinancialScreens,
  resolvePinBootstrapDecision,
} from '@/services/pin-bootstrap-state';

describe('PIN startup state resolution', () => {
  it('rejects an authentication result completed after the app backgrounds', () => {
    expect(canCommitPinAuthentication(4, 5, true)).toBe(false);
    expect(canCommitPinAuthentication(4, 4, false)).toBe(false);
    expect(canCommitPinAuthentication(4, 4, true)).toBe(true);
  });

  it('does not mount financial screens until no-PIN state is explicit or PIN succeeds', () => {
    expect(mayMountFinancialScreens(null, true)).toBe(false);
    expect(mayMountFinancialScreens('recovery-required', true)).toBe(false);
    expect(mayMountFinancialScreens('pin-required', false)).toBe(false);
    expect(mayMountFinancialScreens('no-pin', false)).toBe(false);
    expect(mayMountFinancialScreens('no-pin', true)).toBe(true);
    expect(mayMountFinancialScreens('pin-required', true)).toBe(true);
  });

  it('accepts only positively recorded no-PIN installations', () => {
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: true,
      persistedState: 'disabled',
      credentialState: 'missing',
    })).toBe('no-pin');
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: false,
      persistedState: 'disabled',
      credentialState: 'missing',
    })).toBe('no-pin');
  });

  it('classifies a genuinely fresh install for a write-before-open no-PIN marker', () => {
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: false,
      persistedState: null,
      credentialState: 'missing',
    })).toBe('fresh-no-pin');
  });

  it('requires the PIN for valid and partially removed protected credentials', () => {
    for (const persistedState of ['enabled', 'setup-in-progress', 'removal-in-progress', null] as const) {
      expect(resolvePinBootstrapDecision({
        databaseFilesExist: true,
        persistedState,
        credentialState: 'present',
      })).toBe('pin-required');
    }
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: true,
      persistedState: 'disabled',
      credentialState: 'present',
    })).toBe('pin-required');
  });

  it('fails closed for missing credentials on an existing or orphaned database state', () => {
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: true,
      persistedState: null,
      credentialState: 'missing',
    })).toBe('recovery-required');
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: true,
      persistedState: 'enabled',
      credentialState: 'missing',
    })).toBe('recovery-required');
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: false,
      persistedState: null,
      credentialState: 'present',
    })).toBe('recovery-required');
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: false,
      persistedState: 'enabled',
      credentialState: 'present',
    })).toBe('recovery-required');
  });

  it('routes corrupted metadata and interrupted transitions to guarded recovery', () => {
    for (const persistedState of ['corrupt', 'setup-in-progress', 'removal-in-progress'] as const) {
      expect(resolvePinBootstrapDecision({
        databaseFilesExist: true,
        persistedState,
        credentialState: 'missing',
      })).toBe('recovery-required');
    }
    expect(resolvePinBootstrapDecision({
      databaseFilesExist: true,
      persistedState: 'disabled',
      credentialState: 'corrupt',
    })).toBe('recovery-required');
  });
});
