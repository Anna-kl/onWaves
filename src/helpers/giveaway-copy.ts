/** Сумма и знак рубля остаются на одной строке. */
export function keepAmountsIntact(text: string): string {
  return text
    .replace(/(\d)[ \u00a0](?=\d)/g, '$1\u00a0')
    .replace(/(\d)[ \u00a0](?=₽)/g, '$1\u00a0');
}

function servicesAfterDo(count: number): string {
  const tens = count % 100;
  const ones = count % 10;
  return ones === 1 && tens !== 11 ? `${count} услуги` : `${count} услуг`;
}

function visitsAfterZa(count: number): string {
  const tens = count % 100;
  const ones = count % 10;
  if (ones === 1 && tens !== 11) return `${count} визит`;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${count} визита`;
  return `${count} визитов`;
}

/** Строка лимита приза. Для одного места не пишет «1 услуг за 1 визита». */
export function prizeAllowanceLine(maxServices: number, maxVisits: number, allowTopUp: boolean): string {
  const limit = maxServices === 1 && maxVisits === 1
    ? 'Одна услуга за один визит.'
    : `До ${servicesAfterDo(maxServices)} за ${visitsAfterZa(maxVisits)}.`;
  const tail = allowTopUp ? 'Сверх остатка можно доплатить.' : 'Выберите услуги в пределах остатка.';
  return `${limit} ${tail}`;
}
