import test from 'node:test';
import assert from 'node:assert/strict';
import { buildForecastAssistantFacts, generateForecastRecommendations, resetForecastAssistantCacheForTests, validateForecastRecommendations } from './forecasting-assistant.js';

function planningFixture() {
  return {
    history: { approvedReportCount: 3 }, historyDays: 180,
    generatedAt: '2026-11-07T02:00:00.000Z',
    dataWarnings: ['One expected shift report is missing; missing is unknown, not zero sales.'],
    forecasts: [
      { forecastDate: '2026-11-08', productId: 'product-a', productName: 'Pandesal', unit: 'piece', forecastQty: 5, sampleCount: 2 },
      { forecastDate: '2026-11-08', productId: 'product-b', productName: 'Ensaymada', unit: 'piece', forecastQty: null, sampleCount: 0 },
    ],
    production: [
      { productId: 'product-a', productName: 'Pandesal', productUnit: 'piece', recommendedProduction: 2, stockBasis: 'approved_shift_count_plus_later_inventory_ledger', recipeAvailable: true },
      { productId: 'product-b', productName: 'Ensaymada', productUnit: 'piece', recommendedProduction: null, stockBasis: 'no_approved_count', recipeAvailable: false },
    ],
    ingredientPlan: [{ ingredientId: 'ingredient-a', ingredientName: 'Flour', unit: 'kg', usableStock: null, safetyStock: null, expectedIncoming: 0, shortage: null, suggestedPurchaseQuantity: null }],
  };
}

test('assistant context separates approved history, predictions, plans, and unverified inventory', () => {
  const facts = buildForecastAssistantFacts(planningFixture(), 7, '2026-11-07');
  assert.ok(facts.some(fact => fact.source === 'approved_history' && fact.context.includes('3 approved')));
  assert.ok(facts.some(fact => fact.source === 'deterministic_prediction' && fact.context.includes('baseline is 5')));
  assert.ok(facts.some(fact => fact.source === 'deterministic_prediction' && fact.context.includes('incomplete')));
  assert.ok(facts.some(fact => fact.source === 'inventory_status' && fact.context.includes('unverified')));
  assert.ok(facts.some(fact => fact.source === 'data_quality' && fact.context.includes('not zero sales')));
  assert.equal(facts.find(fact => fact.kind === 'demand' && fact.targetId === 'product-a').suggestionLimit, null, 'incomplete report history cannot support a numeric AI estimate');
});

test('mocked recommendations are constrained to supplied targets and evidence and cached', async () => {
  resetForecastAssistantCacheForTests();
  const completePlanning = planningFixture();
  completePlanning.dataWarnings = [];
  const facts = buildForecastAssistantFacts(completePlanning, 7, '2026-11-07');
  let calls = 0;
  const chat = async ({ messages }) => {
    calls += 1;
    const input = JSON.parse(messages[1].content);
    const demand = input.facts.find(fact => fact.kind === 'demand' && fact.targetId === 'product-a');
    return JSON.stringify({ recommendations: [{ kind: 'demand', targetId: 'product-a', action: 'review_demand', evidenceIds: [demand.id], suggestedQuantity: 7 }] });
  };
  let verifications = 0;
  const options = { facts, model: 'mock-text-model', chat, verifyModel: async () => { verifications += 1; } };
  const first = await generateForecastRecommendations(options);
  const second = await generateForecastRecommendations(options);
  assert.equal(first[0].targetName, 'Pandesal');
  assert.equal(first[0].suggestedQuantity, 7);
  assert.equal(first[0].unit, 'piece');
  assert.equal(first[0].evidence[0].source, 'deterministic_prediction');
  assert.deepEqual(Object.keys(first[0]).sort(), ['action','evidence','kind','suggestedQuantity','targetId','targetName','unit'].sort(), 'assistant output contains review suggestions only, not operation requests');
  assert.deepEqual(second, first);
  assert.equal(calls, 1);
  assert.equal(verifications, 1);
});

test('recommendation cache is isolated by bakery scope', async () => {
  resetForecastAssistantCacheForTests();
  const facts = buildForecastAssistantFacts(planningFixture(), 7, '2026-11-07');
  let calls = 0;
  const options = { facts, model: 'mock-scope-model', chat: async () => { calls += 1; return '{"recommendations":[]}'; }, verifyModel: async () => {} };
  await generateForecastRecommendations({ ...options, scopeKey: 'bakery-a' });
  await generateForecastRecommendations({ ...options, scopeKey: 'bakery-a' });
  await generateForecastRecommendations({ ...options, scopeKey: 'bakery-b' });
  assert.equal(calls, 2);
});

test('invalid AI recommendation targets and evidence are rejected', () => {
  const completePlanning = planningFixture();
  completePlanning.dataWarnings = [];
  const facts = buildForecastAssistantFacts(completePlanning, 7, '2026-11-07');
  assert.throws(() => validateForecastRecommendations(JSON.stringify({ recommendations: [{ kind: 'production', targetId: 'foreign-product', action: 'review_production', evidenceIds: [facts[0].id] }] }), facts), error => error.code === 'AI_INVALID_RESPONSE');
  assert.throws(() => validateForecastRecommendations(JSON.stringify({ recommendations: [{ kind: 'production', targetId: 'product-a', action: 'review_production', evidenceIds: ['unknown-fact'] }] }), facts), error => error.code === 'AI_INVALID_RESPONSE');
  const demand = facts.find(fact => fact.kind === 'demand' && fact.targetId === 'product-a');
  assert.throws(() => validateForecastRecommendations(JSON.stringify({ recommendations: [{ kind: 'demand', targetId: 'product-a', action: 'review_demand', evidenceIds: [demand.id], suggestedQuantity: demand.suggestionLimit + 1 }] }), facts), error => error.code === 'AI_INVALID_RESPONSE');
  const sparse = facts.find(fact => fact.kind === 'demand' && fact.targetId === 'product-b');
  assert.throws(() => validateForecastRecommendations(JSON.stringify({ recommendations: [{ kind: 'demand', targetId: 'product-b', action: 'review_demand', evidenceIds: [sparse.id], suggestedQuantity: 1 }] }), facts), error => error.code === 'AI_INVALID_RESPONSE');
});

