import { formatCentavos } from '@/utils/currency';

export const HIDDEN_AMOUNT = '₱ ••••';

export function formatVisibleCentavos(centavos: number, hidden: boolean): string {
  return hidden ? HIDDEN_AMOUNT : formatCentavos(centavos);
}
