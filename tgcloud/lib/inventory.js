export const DEFAULT_THRESHOLDS = Object.freeze([7, 3, 1]);

export function validateStockInput(input) {
  if (!input || typeof input !== 'object') throw new TypeError('Stock is required');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const category = typeof input.category === 'string' ? input.category.trim() : '';
  if (!name || name.length > 100 || !category || category.length > 40) throw new RangeError('Invalid stock name or category');
  assertStock(input);
  return { name, category, quantity: input.quantity, dailyUse: input.dailyUse };
}

export function assertStock(input) {
  if (!input || typeof input !== 'object') throw new TypeError('Stock is required');
  for (const field of ['quantity', 'dailyUse']) {
    if (!Number.isSafeInteger(input[field]) || input[field] < 0) {
      throw new RangeError(`${field} must be a non-negative integer`);
    }
  }
}

export function forecastDays(stock) {
  assertStock(stock);
  if (stock.dailyUse === 0) return null;
  return Math.ceil(stock.quantity / stock.dailyUse);
}

export function applyMovement(stock, delta) {
  assertStock(stock);
  if (!Number.isSafeInteger(delta) || delta === 0) throw new RangeError('Invalid movement');
  const quantity = stock.quantity + delta;
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new RangeError('Insufficient stock');
  return { ...stock, quantity, cycle: stock.cycle + (delta > 0 ? 1 : 0), version: stock.version + 1 };
}

export function nextThreshold({ previousDays, currentDays, enabled = DEFAULT_THRESHOLDS, delivered = [] }) {
  if (currentDays === null || previousDays === null) return null;
  const thresholds = [...new Set(enabled)].filter(n => Number.isSafeInteger(n) && n >= 0)
    .sort((a, b) => a - b);
  // Only a threshold crossed in this cycle can be sent. The smallest crossed value is most urgent.
  const mostUrgent = thresholds.find(n => previousDays > n && currentDays <= n);
  return mostUrgent === undefined || delivered.includes(mostUrgent) ? null : mostUrgent;
}
