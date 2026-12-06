export type PinInputKey = string | 'backspace';

export function applyPinInputKey(pin: string, key: PinInputKey): string {
  if (key === 'backspace') {
    return pin.slice(0, -1);
  }
  if (!/^\d$/.test(key) || pin.length >= 6) {
    return pin;
  }
  return `${pin}${key}`;
}
