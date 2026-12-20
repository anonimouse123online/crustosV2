export function parsePesoCents(value) {
  const text = String(value ?? '0').trim();
  const match = text.match(/^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const absolute = BigInt(match[2]) * 100n + BigInt((match[3] || '').padEnd(2, '0') || '0');
  return match[1] ? -absolute : absolute;
}

export function formatPesoCents(value) {
  const cents = typeof value === 'bigint' ? value : BigInt(value ?? 0);
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  return `${negative ? '−' : ''}₱${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

export function formatPeso(value) {
  if (value == null) return 'Not counted';
  const cents = parsePesoCents(value);
  return cents == null ? '₱0.00' : formatPesoCents(cents);
}
