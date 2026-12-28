/** `$1 147,50`, or `$147` when there are no cents. */
export function formatUsd(cents: number): string {
  const dollars = cents / 100;
  const amount = Math.abs(dollars).toLocaleString('ru-RU', {
    minimumFractionDigits: Number.isInteger(dollars) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${dollars < 0 ? '-' : ''}$${amount}`;
}
