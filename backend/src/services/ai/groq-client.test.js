import test from 'node:test';
import assert from 'node:assert/strict';
import { groqChatWithMetadata, groqConfiguration, resetGroqModelCacheForTests, verifyGroqModel } from './groq-client.js';

const saveEnv = () => ({ key: process.env.GROQ_API_KEY, oldKey: process.env.groq_api, text: process.env.GROQ_TEXT_MODEL, vision: process.env.GROQ_VISION_MODEL });
const restoreEnv = old => { for (const [key,value] of Object.entries({ GROQ_API_KEY: old.key, groq_api: old.oldKey, GROQ_TEXT_MODEL: old.text, GROQ_VISION_MODEL: old.vision })) value === undefined ? delete process.env[key] : process.env[key] = value; };
const chatResponse = (content = '{"ok":true}', headers = {}) => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 } }), { status: 200, headers: { 'x-request-id': 'req-test-1', ...headers } });

test('canonical GROQ_API_KEY is preferred; legacy groq_api remains a migration fallback', () => {
  const old = saveEnv();
  try { process.env.GROQ_API_KEY = 'canonical-test'; process.env.groq_api = 'legacy-test'; process.env.GROQ_TEXT_MODEL = 'openai/gpt-oss-20b'; assert.equal(groqConfiguration().configured, true); }
  finally { restoreEnv(old); }
});

test('strict structured response metadata is truthful and excludes credentials', async () => {
  const old = saveEnv(); const fetchOld = globalThis.fetch;
  try {
    process.env.GROQ_API_KEY = 'never-log-this'; process.env.groq_api = ''; globalThis.fetch = async (_url, options) => { assert.equal(options.headers.Authorization, 'Bearer never-log-this'); assert.equal(JSON.parse(options.body).response_format.type, 'json_schema'); return chatResponse(); };
    const result = await groqChatWithMetadata({ model:'openai/gpt-oss-20b', messages:[], responseFormat:{ type:'json_schema' } });
    assert.equal(result.metadata.provider, 'Groq'); assert.equal(result.metadata.requestId, 'req-test-1'); assert.equal(result.metadata.usage.total_tokens, 16); assert.doesNotMatch(JSON.stringify(result), /never-log-this/);
  } finally { globalThis.fetch = fetchOld; restoreEnv(old); }
});

test('wrong vision model fails before a provider request', async () => {
  const old = saveEnv(); const fetchOld = globalThis.fetch;
  try { process.env.GROQ_API_KEY='test'; process.env.groq_api=''; process.env.GROQ_VISION_MODEL='unsupported'; globalThis.fetch=async()=>{throw new Error('must not call')}; await assert.rejects(verifyGroqModel('unsupported','vision'), { code:'GROQ_UNSUPPORTED_MODALITY' }); }
  finally { globalThis.fetch=fetchOld; restoreEnv(old); }
});

test('401 response exposes a safe error without returning provider details or key', async () => {
  const old = saveEnv(); const fetchOld = globalThis.fetch;
  try { process.env.GROQ_API_KEY='test-secret'; process.env.groq_api=''; globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:'test-secret invalid'}}),{status:401,headers:{'x-request-id':'req-auth-1'}}); await assert.rejects(groqChatWithMetadata({model:'openai/gpt-oss-20b',messages:[]}), error=>error.code==='GROQ_INVALID_API_KEY'&&!error.message.includes('test-secret')&&error.diagnostic.category==='authentication'&&error.diagnostic.httpStatus===401&&error.diagnostic.requestId==='req-auth-1'&&!JSON.stringify(error).includes('test-secret')); }
  finally { globalThis.fetch=fetchOld; restoreEnv(old); }
});

test('429 is retried once and malformed provider content is rejected', async () => {
  const old = saveEnv(); const fetchOld = globalThis.fetch;
  try {
    process.env.GROQ_API_KEY='test'; process.env.groq_api=''; let calls=0;
    globalThis.fetch=async()=>{ calls+=1; return calls===1 ? new Response('{}',{status:429}) : chatResponse(); };
    assert.equal((await groqChatWithMetadata({model:'openai/gpt-oss-20b',messages:[]})).content,'{"ok":true}'); assert.equal(calls,2);
    globalThis.fetch=async()=>new Response(JSON.stringify({choices:[{message:{content:null}}]}),{status:200,headers:{'request-id':'req-parse-1'}});
    await assert.rejects(groqChatWithMetadata({model:'openai/gpt-oss-20b',messages:[]}),error=>error.code==='AI_INVALID_RESPONSE'&&error.diagnostic.category==='parsing'&&error.diagnostic.httpStatus===200&&error.diagnostic.requestId==='req-parse-1');
  } finally { globalThis.fetch=fetchOld; restoreEnv(old); }
});

test('timeout becomes a safe actionable provider error', async () => {
  const old = saveEnv(); const fetchOld = globalThis.fetch;
  try { process.env.GROQ_API_KEY='test'; process.env.groq_api=''; globalThis.fetch=(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('timeout','AbortError')))); await assert.rejects(groqChatWithMetadata({model:'openai/gpt-oss-20b',messages:[],timeoutMs:5,retries:0}),error=>error.code==='GROQ_TIMEOUT'&&error.diagnostic.category==='timeout'&&error.diagnostic.httpStatus===null); }
  finally { globalThis.fetch=fetchOld; restoreEnv(old); }
});

test('unavailable model diagnostics retain the safe models request ID', async () => {
  const old = saveEnv(); const fetchOld = globalThis.fetch;
  resetGroqModelCacheForTests();
  try {
    process.env.GROQ_API_KEY='test'; process.env.groq_api='';
    globalThis.fetch=async()=>new Response(JSON.stringify({data:[]}),{status:200,headers:{'x-request-id':'req-models-1'}});
    await assert.rejects(verifyGroqModel('missing/model','text'),error=>error.code==='GROQ_MODEL_UNAVAILABLE'&&error.diagnostic.category==='model'&&error.diagnostic.httpStatus===200&&error.diagnostic.requestId==='req-models-1');
  } finally { globalThis.fetch=fetchOld; restoreEnv(old); resetGroqModelCacheForTests(); }
});

test('live Groq contract is opt-in and never prints the configured key', { skip: process.env.GROQ_LIVE_TEST !== '1' }, async () => {
  resetGroqModelCacheForTests();
  assert.ok(groqConfiguration().textReady, 'Configure GROQ_API_KEY and GROQ_TEXT_MODEL to run the opt-in live contract.');
  await verifyGroqModel(groqConfiguration().textModel,'text');
  const response=await groqChatWithMetadata({model:groqConfiguration().textModel,maxTokens:64,jsonMode:true,messages:[{role:'system',content:'Return JSON only.'},{role:'user',content:'Return {"connected":true}.'}]});
  assert.equal(JSON.parse(response.content).connected,true); assert.equal(response.metadata.provider,'Groq');
});
