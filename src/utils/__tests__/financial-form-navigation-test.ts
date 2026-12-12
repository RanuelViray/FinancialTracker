import { financialFormScreenOptions } from '@/utils/financial-form-navigation';

describe('financial form navigation', () => {
  it('keeps native swipe dismissal disabled for financial form routes', () => {
    expect(financialFormScreenOptions).toEqual({
      presentation: 'modal',
      gestureEnabled: false,
    });
  });
});
