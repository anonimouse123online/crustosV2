import { AppError } from '../../errors.js';

const API_BASE = 'https://api.groq.com/openai/v1';
const VISION_MODELS = new Set(['qwen/qwen3.8-27b']);
let modelCache = { expiresAt: 0, ids: new Set(), requestId: null };
const responseRequestId = response => response.headers.get('x-request-id') || response.headers.get('request-id') || null;

export function groqConfiguration() {
  // GROQ_API_KEY is canonical; groq_api remains a temporary backwards-compatible alias.
  const apiKey = (process.env.GROQ_API_KEY || process.env.groq_api || '').trim();
  const visionModel = (process.env.GROQ_VISION_MODEL || '').trim();
  const textModel = (process.env.GROQ_TEXT_MODEL || '').trim();
  return {
    configured: Boolean(apiKey),
    visionReady: Boolean(apiKey && visionModel && VISION_MODELS.has(visionModel)),
    textReady: Boolean(apiKey && textModel),
    visionModel: visionModel || null,
    textModel: textModel || null,
  };
}

function apiKey() { return (process.env.GROQ_API_KEY || process.env.groq_api || '').trim(); }

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function safeFetch(path, options, { retries = 1, timeoutMs = 15_000 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${API_BASE}${path}`, { ...options, signal: controller.signal });
      if (response.ok) return response;
      const status = response.status;
      const requestId = responseRequestId(response);
      const transient = status === 429 || status >= 500;
      if (!transient || attempt === retries) {
        const code = status === 401 ? 'GROQ_INVALID_API_KEY' : status === 404 ? 'GROQ_MODEL_UNAVAILABLE' : status === 429 ? 'GROQ_RATE_LIMITED' : status === 400 ? 'GROQ_INVALID_REQUEST' : 'GROQ_UNAVAILABLE';
        const category=status===404?'model':status===429?'rate_limit':status>=500?'provider':status===401?'authentication':'request';
        throw new AppError(status === 401 ? 503 : status === 429 ? 503 : status === 404 ? 503 : 502, code === 'GROQ_INVALID_API_KEY' ? 'Groq rejected the configured API key.' : code === 'GROQ_MODEL_UNAVAILABLE' ? 'The configured Groq model is unavailable.' : code === 'GROQ_RATE_LIMITED' ? 'Groq is rate-limiting requests. Please try again shortly.' : 'Groq could not complete this request.', code, {category,httpStatus:status,requestId});
      }
      const retryAfter = Number(response.headers.get('retry-after'));
      await sleep(Math.min(1500, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * (2 ** attempt)));
    } catch (error) {
      lastError = error;
      if (error instanceof AppError) throw error;
      if (attempt === retries) {
        const timedOut=error.name==='AbortError'||error.name==='TimeoutError';
        throw new AppError(503, timedOut ? 'Groq request timed out.' : 'Groq is temporarily unavailable.', timedOut ? 'GROQ_TIMEOUT' : 'GROQ_NETWORK_ERROR', {category:timedOut?'timeout':'network',httpStatus:null,requestId:null});
      }
      await sleep(250 * (2 ** attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new AppError(503, 'Groq is temporarily unavailable.', 'GROQ_UNAVAILABLE');
}

export async function verifyGroqModel(model, modality) {
  const config = groqConfiguration();
  if (!config.configured) throw new AppError(503, 'Groq AI is not configured yet. Manual reporting and standard forecasting are still available.', 'GROQ_NOT_CONFIGURED');
  if (!model) throw new AppError(503, `Configure GROQ_${modality === 'vision' ? 'VISION' : 'TEXT'}_MODEL to enable this AI feature.`, 'GROQ_MODEL_NOT_CONFIGURED');
  if (modality === 'vision' && !VISION_MODELS.has(model)) throw new AppError(503, 'The configured model is not on the supported Groq vision-model list.', 'GROQ_UNSUPPORTED_MODALITY');
  if (Date.now() >= modelCache.expiresAt) {
    const response = await safeFetch('/models', { headers: { Authorization: `Bearer ${apiKey()}` } }, { retries: 0, timeoutMs: 5000 });
    let data;try{data=await response.json();}catch{throw new AppError(502,'Groq returned an invalid model-list response.','GROQ_RESPONSE_PARSE_FAILED',{category:'parsing',httpStatus:response.status,requestId:responseRequestId(response)});}
    modelCache = { expiresAt: Date.now() + 60_000, ids: new Set((data.data || []).map(item => item.id)), requestId: responseRequestId(response) };
  }
  if (!modelCache.ids.has(model)) throw new AppError(503, 'The configured Groq model identifier is not currently available to this API key.', 'GROQ_MODEL_UNAVAILABLE',{category:'model',httpStatus:200,requestId:modelCache.requestId});
}

export async function groqChat({ model, messages, maxTokens = 2048, jsonMode = false }) {
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096) throw new AppError(400, 'Invalid AI output limit.', 'AI_REQUEST_INVALID');
  const response = await safeFetch('/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: 0, max_completion_tokens: maxTokens, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }),
  });
  let data;try{data=await response.json();}catch{throw new AppError(502,'Groq returned an invalid response body.','GROQ_RESPONSE_PARSE_FAILED',{category:'parsing',httpStatus:response.status,requestId:responseRequestId(response)});}
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.length > 100_000) throw new AppError(502, 'Groq returned an invalid response.', 'AI_INVALID_RESPONSE',{category:'parsing',httpStatus:response.status,requestId:responseRequestId(response)});
  return content;
}

export async function groqChatWithMetadata(options) {
  const startedAt = new Date();
  const response = await safeFetch('/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: options.model, messages: options.messages, temperature: 0,
      max_completion_tokens: options.maxTokens ?? 2048,
      ...(options.responseFormat ? { response_format: options.responseFormat } : options.jsonMode ? { response_format: { type: 'json_object' } } : {}) }),
  }, { retries: options.retries ?? 1, timeoutMs: options.timeoutMs ?? Number(process.env.GROQ_TIMEOUT_MS || 15_000) });
  let data;try{data=await response.json();}catch{throw new AppError(502,'Groq returned an invalid response body.','GROQ_RESPONSE_PARSE_FAILED',{category:'parsing',httpStatus:response.status,requestId:responseRequestId(response)});}
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.length > 100_000) throw new AppError(502, 'Groq returned an invalid response.', 'AI_INVALID_RESPONSE',{category:'parsing',httpStatus:response.status,requestId:responseRequestId(response)});
  return { content, metadata: { provider: 'Groq', model: options.model, requestId: responseRequestId(response), httpStatus: response.status,
    invokedAt: startedAt.toISOString(), result: 'success', usage: data.usage || null } };
}

export function resetGroqModelCacheForTests() { modelCache = { expiresAt: 0, ids: new Set(), requestId: null }; }
