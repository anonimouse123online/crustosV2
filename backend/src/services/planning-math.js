export function toScaledInteger(value, scale = 4, maxIntegerDigits = 10) {
  if (!Number.isInteger(scale) || scale < 0 || scale > 8 || !Number.isInteger(maxIntegerDigits) || maxIntegerDigits < 1) return null;
  const text = String(value ?? '');
  const match = text.match(new RegExp(`^(\\d{1,${maxIntegerDigits}})(?:\\.(\\d{1,${scale}}))?$`));
  if (!match) return null;
  const factor = 10n ** BigInt(scale);
  return BigInt(match[1]) * factor + BigInt((match[2] || '').padEnd(scale, '0') || '0');
}

export function multiplyScaledToCents(left, right, scale = 4) {
  if (typeof left !== 'bigint' || typeof right !== 'bigint' || !Number.isInteger(scale) || scale < 1 || scale > 8) return null;
  const divisor = 10n ** BigInt((scale * 2) - 2);
  return (left * right + divisor / 2n) / divisor;
}
