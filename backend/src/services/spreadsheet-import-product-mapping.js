import { normalizeProductName } from './spreadsheet-import.js';

const normalizeIdentifier = value => String(value ?? '').trim().toLocaleLowerCase('en-US');
const rowKey = row => row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`;
const isMapped = (row, productById) => row.productMatch === 'existing' && productById.has(row.productId);

function preferBranchProducts(products, branchId) {
  const local = products.filter(product => product.branchId === branchId);
  if (local.length) return local;
  const shared = products.filter(product => product.branchId == null);
  return shared.length ? shared : products;
}

function uniqueBranchMatch(products, branchId) {
  const scoped = preferBranchProducts(products, branchId);
  return scoped.length === 1 ? scoped[0] : null;
}

function createIndexes(products) {
  const byName = new Map();
  const byIdentifier = new Map();
  const byId = new Map();
  for (const product of products) {
    byId.set(product.id, product);
    const name = normalizeProductName(product.name);
    if (name) byName.set(name, [...(byName.get(name) || []), product]);
    for (const identifier of [product.id, product.sku, product.barcode]) {
      const key = normalizeIdentifier(identifier);
      if (key) byIdentifier.set(key, [...(byIdentifier.get(key) || []), product]);
    }
  }
  return { byName, byIdentifier, byId };
}

function correctedRow(row, product, { method, reviewerId, reviewerName, reviewedAt }) {
  const priorCorrection = row.corrections?.productId;
  const original = priorCorrection?.original ?? row.originalValues?.productId ?? row.productId ?? null;
  return {
    ...row,
    productId: product.id,
    productMatch: 'existing',
    matchedProductName: product.name,
    corrections: {
      ...(row.corrections || {}),
      productId: {
        original,
        corrected: product.id,
        reviewerId,
        reviewerName: reviewerName || null,
        reviewedAt,
        sourceCell: row.sourceCells?.productId || null,
        method,
      },
    },
  };
}

/** Apply explicit recurring-name mappings and safe exact matches without changing source values. */
export function mapSpreadsheetImportProducts({
  rows = [],
  products = [],
  branchId,
  mappings = [],
  autoMatchUnambiguous = true,
  reviewerId = null,
  reviewerName = null,
  reviewedAt = new Date().toISOString(),
} = {}) {
  const indexes = createIndexes(products);
  const manualByName = new Map();
  for (const mapping of mappings) {
    const key = normalizeProductName(mapping.sourceName);
    if (!key) throw Object.assign(new Error('Choose a source product name to map.'), { code: 'IMPORT_MAPPING_SOURCE_REQUIRED' });
    if (manualByName.has(key)) throw Object.assign(new Error(`A mapping was supplied more than once for ${mapping.sourceName}.`), { code: 'IMPORT_MAPPING_DUPLICATE_SOURCE' });
    const product = indexes.byId.get(mapping.productId);
    if (!product) throw Object.assign(new Error('Choose an active product from this bakery or its shared catalog.'), { code: 'IMPORT_PRODUCT_MAPPING_INVALID' });
    manualByName.set(key, { ...mapping, key, product });
  }

  const sourceNames = new Map();
  for (const row of rows) {
    const key = normalizeProductName(row.productName);
    if (key) sourceNames.set(key, { sourceName: row.productName, rowCount: (sourceNames.get(key)?.rowCount || 0) + 1 });
  }
  for (const key of manualByName.keys()) {
    if (!sourceNames.has(key)) throw Object.assign(new Error('The selected source product name is not present in this import.'), { code: 'IMPORT_MAPPING_SOURCE_NOT_FOUND' });
  }

  const counts = { manuallyMappedRows: 0, identifierMappedRows: 0, nameMappedRows: 0, unchangedMappedRows: 0, unmatchedRows: 0, ambiguousRows: 0 };
  const appliedMappings = new Map();
  const updatedRows = rows.map(row => {
    if (isMapped(row, indexes.byId)) {
      counts.unchangedMappedRows += 1;
      return row;
    }
    const normalizedName = normalizeProductName(row.productName);
    const manual = manualByName.get(normalizedName);
    if (manual) {
      counts.manuallyMappedRows += 1;
      appliedMappings.set(normalizedName, {
        sourceName: manual.sourceName,
        productId: manual.product.id,
        productName: manual.product.name,
        method: 'manual_source_name',
        rowCount: (appliedMappings.get(normalizedName)?.rowCount || 0) + 1,
      });
      return correctedRow(row, manual.product, { method: 'manual_source_name', reviewerId, reviewerName, reviewedAt });
    }

    if (autoMatchUnambiguous) {
      const identifier = normalizeIdentifier(row.productId);
      const identifierCandidates = identifier ? indexes.byIdentifier.get(identifier) || [] : [];
      const identifierProduct = uniqueBranchMatch(identifierCandidates, branchId);
      if (identifierProduct) {
        counts.identifierMappedRows += 1;
        appliedMappings.set(normalizedName, {
          sourceName: row.productName,
          productId: identifierProduct.id,
          productName: identifierProduct.name,
          method: 'catalog_identifier',
          rowCount: (appliedMappings.get(normalizedName)?.rowCount || 0) + 1,
        });
        return correctedRow(row, identifierProduct, { method: 'catalog_identifier', reviewerId, reviewerName, reviewedAt });
      }
      const nameCandidates = normalizedName ? indexes.byName.get(normalizedName) || [] : [];
      if (nameCandidates.length) {
        const nameProduct = uniqueBranchMatch(nameCandidates, branchId);
        if (nameProduct) {
          counts.nameMappedRows += 1;
          appliedMappings.set(normalizedName, {
            sourceName: row.productName,
            productId: nameProduct.id,
            productName: nameProduct.name,
            method: 'normalized_name',
            rowCount: (appliedMappings.get(normalizedName)?.rowCount || 0) + 1,
          });
          return correctedRow(row, nameProduct, { method: 'normalized_name', reviewerId, reviewerName, reviewedAt });
        }
        counts.ambiguousRows += 1;
        return row;
      }
    }
    counts.unmatchedRows += 1;
    return row;
  });

  return {
    rows: updatedRows,
    ...counts,
    matchedRows: counts.manuallyMappedRows + counts.identifierMappedRows + counts.nameMappedRows,
    mappings: [...appliedMappings.values()].sort((left, right) => left.sourceName.localeCompare(right.sourceName)),
    sourceProductNames: [...sourceNames.entries()].map(([normalizedName, value]) => ({ normalizedName, ...value })),
  };
}

export const spreadsheetImportRowKey = rowKey;
