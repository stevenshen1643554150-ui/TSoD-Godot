export function isCoinAmount(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 &&
    (Number.isSafeInteger(value) ||
      (value < Number.MAX_SAFE_INTEGER / 10 && Number(value.toFixed(1)) === value))
}

export function addCoins(balance: number, change: number) {
  const total = balance + change
  // Normalize fractional payouts to one decimal place without rounding whole-coin transactions.
  return Number.isInteger(total) ? total : Number(total.toFixed(1))
}
