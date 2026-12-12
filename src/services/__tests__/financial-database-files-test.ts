import { shouldOfferOrphanedPinRecovery } from '@/services/financial-database-files';

describe('orphaned iOS PIN recovery eligibility', () => {
  it('offers recovery only when iOS has a PIN but no database artifacts', () => {
    expect(shouldOfferOrphanedPinRecovery('ios', true, false)).toBe(true);
    expect(shouldOfferOrphanedPinRecovery('ios', true, true)).toBe(false);
    expect(shouldOfferOrphanedPinRecovery('ios', false, false)).toBe(false);
    expect(shouldOfferOrphanedPinRecovery('android', true, false)).toBe(false);
    expect(shouldOfferOrphanedPinRecovery('web', true, false)).toBe(false);
  });
});
