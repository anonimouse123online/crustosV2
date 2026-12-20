function normalizeName(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function similarity(left, right) {
  if (!left || !right) return 0;
  const previous = Array.from({ length: right.length + 1 }, (_, i) => i);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = previous[0]; previous[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const old = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = old;
    }
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length, 1);
}

export function matchProductName(name, catalog) {
  const normalized = normalizeName(name);
  const exact = catalog.filter(product => product.name.trim().toLocaleLowerCase('en') === String(name || '').trim().toLocaleLowerCase('en'));
  if (exact.length === 1) return { status: 'exact', matchedProductId: exact[0].id, candidates: exact.slice(0, 3).map(item => ({ id: item.id, name: item.name })) };
  const normal = catalog.filter(product => normalizeName(product.name) === normalized);
  if (normal.length === 1) return { status: 'normalized', matchedProductId: normal[0].id, candidates: normal.slice(0, 3).map(item => ({ id: item.id, name: item.name })) };
  const ranked = catalog.map(product => ({ id: product.id, name: product.name, score: similarity(normalized, normalizeName(product.name)) })).filter(item => item.score >= 0.72).sort((a,b) => b.score - a.score).slice(0, 3);
  if (!ranked.length) return { status: 'unmatched', matchedProductId: null, candidates: [] };
  return { status: ranked.length === 1 && ranked[0].score >= 0.9 ? 'suggested' : 'ambiguous', matchedProductId: null, candidates: ranked };
}
