import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSalesExtraction } from './ai-validation.js';
import { matchProductName } from './product-matching.js';
import { extractSalesImage } from './sales-image-extraction.js';
import { groqConfiguration } from './groq-client.js';

test('sales extraction parser accepts only known values and returns no product IDs from the model', () => {
  const parsed = parseSalesExtraction(JSON.stringify({
    reportDate: '2026-11-06', shift: 'MORNING', totalSales: 120,
    products: [{ productName: 'Pandesal', beginningQty: 20, producedQty: 10, pullOutQty: 1, deliveryOutQty: 2, returnsInQty: 1, endingBalance: 8, unitPrice: 10, confidence: 0.95 }],
    handwrittenNotes: ['Count verified'], warnings: [],
  }));
  assert.equal(parsed.totalSales, 120);
  assert.equal(parsed.products[0].returnsInQty, 1);
  assert.equal(Object.hasOwn(parsed.products[0], 'productId'), false);
  assert.throws(() => parseSalesExtraction('{"products":[],"unexpected":"value"}'), error => error.code === 'AI_INVALID_RESPONSE');
  assert.throws(() => parseSalesExtraction(JSON.stringify({ products: [{ productName: 'Pandesal', beginningQty: -1 }] })), error => error.code === 'AI_INVALID_RESPONSE');
  assert.throws(() => parseSalesExtraction(JSON.stringify({ products: [{ productName: 'Pandesal', beginningQty: 1.5 }] })), error => error.code === 'AI_INVALID_RESPONSE');
  assert.throws(() => parseSalesExtraction(JSON.stringify({ products: [{ productName: 'Pandesal', unitPrice: 1.239 }] })), error => error.code === 'AI_INVALID_RESPONSE');
  assert.throws(() => parseSalesExtraction(JSON.stringify({ products: [{ productName: 'Pan de Sal' }, { productName: ' pan-de-sal ' }] })), error => error.code === 'AI_DUPLICATE_PRODUCT_ROWS');
  assert.throws(() => parseSalesExtraction(JSON.stringify({ reportDate: '2026-02-31', products: [] })), error => error.code === 'AI_INVALID_RESPONSE');
});

test('catalog matching only auto-matches unique exact or normalized names', () => {
  const catalog = [{ id: 'p1', name: 'Pan de Sal' }, { id: 'p2', name: 'Pan de Sal' }, { id: 'p3', name: 'Spanish Bread' }];
  assert.equal(matchProductName('Spanish Bread', catalog).matchedProductId, 'p3');
  assert.equal(matchProductName('Pan de Sal', catalog).status, 'ambiguous');
  assert.equal(matchProductName('Completely unknown', catalog).status, 'unmatched');
});

test('extraction rejects invalid images before any Groq request', async () => {
  await assert.rejects(extractSalesImage({ image: Buffer.alloc(0), mimeType: 'image/jpeg', catalog: [] }), error => error.code === 'IMAGE_SIZE_INVALID');
  await assert.rejects(extractSalesImage({ image: Buffer.from('x'), mimeType: 'text/plain', catalog: [] }), error => error.code === 'IMAGE_TYPE_INVALID');
});

test('sales extraction can use a mocked Groq response and only maps products from the supplied catalog', async () => {
  const keys = ['groq_api', 'GROQ_VISION_MODEL'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  let request;
  try {
    process.env.groq_api = 'test-key';
    process.env.GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';
    const result = await extractSalesImage({
      image: Buffer.from('test image'), mimeType: 'image/jpeg', catalog: [{ id: 'bakery-product-1', name: 'Pandesal' }],
      verifyModel: async (model, modality) => { assert.equal(model, 'qwen/qwen3.8-27b'); assert.equal(modality, 'vision'); },
      chat: async input => { request = input; return JSON.stringify({ products: [{ productName: 'Pandesal', beginningQty: 12 }] }); },
    });
    assert.equal(result.products[0].match.matchedProductId, 'bakery-product-1');
    assert.equal(request.model, 'qwen/qwen3.8-27b');
    assert.match(request.messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,/);
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});

test('Groq extraction stays unavailable without credentials and configured models', async () => {
  const keys = ['GROQ_API_KEY', 'groq_api', 'GROQ_VISION_MODEL', 'GROQ_TEXT_MODEL'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) process.env[key] = '';
    assert.deepEqual(groqConfiguration(), { configured: false, visionReady: false, textReady: false, visionModel: null, textModel: null });
    await assert.rejects(extractSalesImage({ image: Buffer.from('valid-sized payload'), mimeType: 'image/jpeg', catalog: [] }), error => error.code === 'GROQ_NOT_CONFIGURED');
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});
