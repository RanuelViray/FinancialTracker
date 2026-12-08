export function focusTransactionAmount(
  scrollToAmount: () => void,
  focusInput: () => void,
): void {
  scrollToAmount();
  focusInput();
}
