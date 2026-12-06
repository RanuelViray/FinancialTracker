import { applyPinInputKey } from '@/utils/pin-input';

describe('PIN keypad input', () => {
  it('accumulates six sequential digits and ignores extra input', () => {
    const pin = [...'123456'].reduce(
      (current, digit) => applyPinInputKey(current, digit),
      '',
    );

    expect(pin).toBe('123456');
    expect(applyPinInputKey(pin, '7')).toBe(pin);
  });

  it('deletes only the last digit and rejects non-digit keys', () => {
    expect(applyPinInputKey('123456', 'backspace')).toBe('12345');
    expect(applyPinInputKey('12345', 'x')).toBe('12345');
  });
});
