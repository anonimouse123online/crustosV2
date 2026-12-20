import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

let vite;
let SpreadsheetInvestigationReport;
let getUniqueFindingSourceRowIds;
let getBulkAcknowledgmentErrorMessage;
let getLinkedReportNavigationPath;
let getFindingValuePresentation;
let SpreadsheetFindingValues;
let defaultSettings;
let sourceRowMatchesIdentity;
let findSourceRowIndex;
let getSourceRowIdentityKey;
let AcknowledgeFindingsDialogContent;
let Dialog;

function renderInvestigation(props) {
  const client = new QueryClient();
  return renderToString(React.createElement(QueryClientProvider, { client }, React.createElement(SpreadsheetInvestigationReport, props)));
}

before(async () => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => ({ matches: false, media: '', onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } }) } });
  vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../../pages/test-router-shim.js', import.meta.url)) }] },
  });
  ({ default: SpreadsheetInvestigationReport, getUniqueFindingSourceRowIds, getBulkAcknowledgmentErrorMessage, AcknowledgeFindingsDialogContent } = await vite.ssrLoadModule('/src/components/shift-reports/SpreadsheetInvestigationReport.jsx'));
  ({ Dialog } = await vite.ssrLoadModule('/src/components/ui/dialog.jsx'));
  ({ default: SpreadsheetFindingValues, getFindingValuePresentation } = await vite.ssrLoadModule('/src/components/shift-reports/SpreadsheetFindingValues.jsx'));
  ({ DEFAULT_SETTINGS: defaultSettings } = await vite.ssrLoadModule('/src/lib/settings.js'));
  ({ getLinkedReportNavigationPath, sourceRowMatchesIdentity, findSourceRowIndex, getSourceRowIdentityKey } = await vite.ssrLoadModule('/src/components/shift-reports/SpreadsheetImportPanel.jsx'));
});

after(async () => { await vite?.close(); Reflect.deleteProperty(globalThis, 'window'); });

test('investigation dashboard renders persisted summary, Groq explanation, and exact source-row action', () => {
  const investigation = {
    title: 'Bakery investigation report',
    executiveSummary: 'One source amount needs review.',
    aiNarrative: 'Compare the cited sales entry with the original sheet.',
    ai: { status: 'analyzed', model: 'fixture-model', explainedFindingCount: 1, requestId: 'fixture-request' },
    summary: { findingCount: 1, countsByCategory: { missing_sales_amount: 1 }, countsBySeverity: { high: 1, medium: 0, low: 0, info: 0 } },
    findings: [{
      id: 'finding-1', category: 'missing_sales_amount', severity: 'high', status: 'Open',
      title: 'Missing sales amount', productName: 'Monay S.', branchName: 'Biasong',
      businessDate: '2026-07-29', shiftType: 'morning', explanation: 'The source amount is blank.',
      sourceRowId: 'source-row-3', sourceRowIds: ['source-row-3'], highlightFields: ['totalAmount'],
      source: { sheet: '7-29-26-AM', row: 3, cells: { totalAmount: 'L3' } },
      aiInterpretation: 'Verify the blank sales cell.', aiPossibleHypotheses: ['The amount may not have been entered.'],
    }],
  };
  const html = renderInvestigation({
    jobId: 'fixture-job', investigation, onViewRow() {},
  });

  assert.match(html, /Actionable findings/);
  assert.match(html, />1<\/p>/);
  assert.match(html, /Groq explanations.*fixture-model.*1 findings explained/);
  assert.match(html, /Compare the cited sales entry with the original sheet\./);
  assert.match(html, /7-29-26-AM/);
  assert.match(html, /totalAmount L3/);
  assert.match(html, /View affected row.*Monay S\..*7-29-26-AM row 3/);
  assert.match(html, /Groq interpretation.*hypotheses only/);
});

test('repeated source-row references render once with a stable unique row key', () => {
  const finding = { sourceRowId: 'row_42541262ff0ff7b2eb9f0e2ac1935d09', sourceRowIds: ['row_42541262ff0ff7b2eb9f0e2ac1935d09', 'row-other', 'row-other'] };
  assert.deepEqual(getUniqueFindingSourceRowIds(finding), ['row_42541262ff0ff7b2eb9f0e2ac1935d09', 'row-other']);
});

test('affected row lookup matches worksheet, spreadsheet row, and source identity across pages', () => {
  const rows = [
    { sourceRowId: 'row-22-a', sourceSheet: 'Morning', sourceRow: 22 },
    { sourceRowId: 'row-22-b', sourceSheet: 'Evening', sourceRow: 22 },
    { sourceRowId: 'row-23-b', sourceSheet: 'Evening', sourceRow: 23 },
  ];
  const target = { jobId: 'job-a', sourceRowId: 'row-22-b', sourceSheet: 'Evening', sourceRow: 22 };

  assert.equal(findSourceRowIndex(rows, target), 1);
  assert.equal(sourceRowMatchesIdentity(rows[0], target), false);
  assert.equal(sourceRowMatchesIdentity(rows[1], target), true);
  assert.equal(getSourceRowIdentityKey({ ...target }), getSourceRowIdentityKey({ ...target }));
  assert.notEqual(getSourceRowIdentityKey(target), getSourceRowIdentityKey({ ...target, sourceSheet: 'Morning' }));
  assert.notEqual(getSourceRowIdentityKey(target), getSourceRowIdentityKey({ ...target, jobId: 'job-b' }));
});

test('full report navigation is a separate action with an encoded report route', () => {
  assert.equal(getLinkedReportNavigationPath('report-42'), '/shift-reports/report-42');
  assert.equal(getLinkedReportNavigationPath(null), null);
});

test('stock finding comparison preserves positive, negative, and zero difference signs', () => {
  const create = (recorded, calculated, difference) => getFindingValuePresentation({
    category: 'stock_reconciliation', businessDate: '2026-07-29', productName: 'Monay S.',
    recordedValues: { endingQty: recorded, beginningQty: 40, producedQty: 0, pullOutQty: 13, quantitySold: 0 },
    calculatedValues: { expectedEndingQty: calculated }, difference,
  });
  const negative = create(27, 0, -27);
  assert.equal(negative.comparison.recorded, '27 pcs');
  assert.equal(negative.comparison.calculated, '0 pcs');
  assert.equal(negative.difference, '-27 pcs');
  assert.match(negative.verification, /workbook records 27 pcs remaining units, but the calculated stock is 0 pcs/);
  assert.equal(create(10, 12, 2).difference, '2 pcs');
  assert.equal(create(0, 0, 0).difference, '0 pcs');
});

test('missing values stay Not recorded and sales comparisons use Philippine pesos', () => {
  const missing = getFindingValuePresentation({ category: 'missing_sales_amount', businessDate: '2026-07-29', recordedValues: { salesAmount: null, quantitySold: 27, unitPrice: 5 }, calculatedValues: { lineSales: 135 }, difference: null });
  assert.equal(missing.comparison.recorded, 'Not recorded');
  assert.equal(missing.comparison.calculated, '₱135.00');
  assert.equal(missing.difference, 'Not recorded');
  const sales = getFindingValuePresentation({ category: 'sales_amount_mismatch', recordedValues: { salesAmount: 120, quantitySold: 12, unitPrice: 10 }, calculatedValues: { lineSales: 100 }, difference: -20 });
  assert.equal(sales.comparison.recorded, '₱120.00');
  assert.equal(sales.comparison.calculated, '₱100.00');
  assert.equal(sales.difference, '-₱20.00');
});

test('category-aware presentation retains shift coverage, duplicate, price, unusual quantity, and carryover details', () => {
  const coverage = getFindingValuePresentation({ category: 'shift_not_present_in_source', shiftType: 'night', recordedValues: { presentShift: 'morning' }, calculatedValues: {} });
  assert.equal(coverage.comparison.calculated, 'Night shift report');
  const duplicate = getFindingValuePresentation({ category: 'duplicate_product_in_shift', recordedValues: { sourceRowCount: 2, productNames: ['Monay S.', 'monay s.'] }, calculatedValues: {} });
  assert.equal(duplicate.comparison.recorded, '2');
  assert.match(duplicate.comparison.calculated, /Monay S\., monay s\./);
  const price = getFindingValuePresentation({ category: 'product_price_variance', recordedValues: { observedUnitPrices: [5, 6.5] }, calculatedValues: {} });
  assert.match(price.comparison.recorded, /₱5\.00, ₱6\.50/);
  const unusual = getFindingValuePresentation({ category: 'unusual_produced_quantity', recordedValues: { producedQty: 90, sampleCount: 8 }, calculatedValues: { typicalUpperRange: 50 } });
  assert.equal(unusual.comparison.recorded, '90 pcs');
  assert.equal(unusual.comparison.calculated, '50 pcs');
  const carryover = getFindingValuePresentation({ category: 'stock_carryover_difference', recordedValues: { previousNightEndingQty: 22, morningBeginningQty: 25 }, calculatedValues: { expectedMorningBeginningQty: 22 }, difference: -3 });
  assert.equal(carryover.comparison.recordedLabel, 'Morning Beginning Stock');
  assert.equal(carryover.difference, '-3 pcs');
});

test('finding details render labeled comparisons and keep raw calculation data in a collapsed technical section', () => {
  const finding = {
    category: 'stock_reconciliation', businessDate: '2026-07-29', productName: 'Monay S.',
    recordedValues: { beginningQty: 27, endingQty: 27, quantitySold: 0 },
    calculatedValues: { expectedEndingQty: 0 }, difference: -27,
  };
  const html = renderToStaticMarkup(React.createElement(SpreadsheetFindingValues, { finding }));
  assert.match(html, /Recorded Ending Stock/);
  assert.match(html, /Calculated Ending Stock/);
  assert.match(html, /Difference/);
  assert.match(html, /workbook records 27 pcs remaining units, but the calculated stock is 0 pcs/);
  assert.match(html, /Technical Details/);
  assert.match(html, /<details class="rounded border bg-background px-3 py-2 text-xs"><summary/);
  assert.match(html, /Beginning Stock/);
});

test('investigation rendering preserves Filipino names and valid Unicode punctuation', () => {
  const finding = {
    id: 'finding-unicode', category: 'stock_reconciliation', severity: 'medium', status: 'Open',
    title: 'Stock movement review', productName: 'Pandesal ni Aling Ñora',
    businessDate: '2026-07-29', shiftType: 'morning', explanation: 'Check the ube filling — verify the source count.',
    sourceRowId: 'row-unicode', source: { sheet: 'Biyernes', row: 22, cells: { productName: 'A22' } },
  };
  const html = renderInvestigation({
    jobId: 'fixture-unicode', investigation: { findings: [finding], summary: { findingCount: 1, countsByCategory: {}, countsBySeverity: {} } }, onViewRow() {},
  });
  assert.ok(html.includes('Pandesal ni Aling Ñora'));
  assert.ok(html.includes('—'));
  assert.ok(html.includes('·'));
  assert.equal(html.includes(String.fromCodePoint(194)), false);
});

test('authorized investigation report exposes Acknowledge All beside Refresh findings', () => {
  const html = renderInvestigation({ jobId: 'fixture-ack', investigation: { findings: [], summary: { findingCount: 0, countsByCategory: {}, countsBySeverity: {} } }, canAcknowledge: true, onViewRow() {} });
  assert.match(html, /Acknowledge All/);
  assert.match(html, /Refresh findings/);
});

test('acknowledgment dialog content shows workbook, branch, all severity counts, and correct actions', () => {
  const html = renderToStaticMarkup(React.createElement(Dialog, { open: true }, React.createElement(AcknowledgeFindingsDialogContent, {
    counts: { totalUnresolved: 9, highSeverity: 4, mediumSeverity: 3, lowSeverity: 2 },
    sourceFileName: 'JULY-2026.xlsx', branchName: 'Biasong', onCancel() {}, onConfirm() {},
  })));
  assert.match(html, /Acknowledge Investigation Findings/);
  assert.match(html, /JULY-2026\.xlsx/);
  assert.match(html, /Biasong/);
  assert.match(html, /Total findings/);
  assert.match(html, /High severity/);
  assert.match(html, /Medium severity/);
  assert.match(html, /Low severity/);
  assert.match(html, /Acknowledgment records that these findings have been reviewed/);
  assert.match(html, /Acknowledge 9 Findings/);
  assert.match(html, /Cancel/);
});

test('acknowledgment dialog disables actions and shows progress while submitting', () => {
  const html = renderToStaticMarkup(React.createElement(Dialog, { open: true }, React.createElement(AcknowledgeFindingsDialogContent, {
    counts: { totalUnresolved: 9, highSeverity: 4, mediumSeverity: 3, lowSeverity: 2 },
    sourceFileName: 'JULY-2026.xlsx', branchName: 'Biasong', busy: true, onCancel() {}, onConfirm() {},
  })));
  assert.match(html, /Acknowledging…/);
  assert.equal((html.match(/disabled=""/g) || []).length, 2);
});

test('bulk acknowledgment failures give actionable status verification guidance', () => {
  assert.match(getBulkAcknowledgmentErrorMessage({ status: 500, message: 'Internal server error' }), /Refresh the report to verify their current status before retrying/);
  assert.equal(getBulkAcknowledgmentErrorMessage({ status: 403, message: 'Investigation reviews are limited to the account operational bakery.' }), 'Investigation reviews are limited to the account operational bakery.');
});

test('default application currency symbol is the Philippine peso sign', () => {
  assert.equal(defaultSettings.currency_symbol, String.fromCodePoint(8369));
});
