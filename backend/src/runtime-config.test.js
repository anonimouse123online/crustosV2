import test from 'node:test';
import assert from 'node:assert/strict';
import { frontendOrigins, getRuntimeConfig } from './runtime-config.js';

const secret = 'sR8x_wA2qM6vK9pL3nC7tF4dH1jB5yE0';
const localEnv = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/crustos_v2?schema=public',
  JWT_SECRET: secret,
  FRONTEND_ORIGIN: 'http://localhost:5173',
  PORT: '5001',
};

test('development runtime remains restricted to local crustos_v2 and keeps the requested host', () => {
  assert.deepEqual(getRuntimeConfig(localEnv), {
    isProduction: false,
    databaseName: 'crustos_v2',
    host: undefined,
    port: 5001,
    frontendOrigins: ['http://localhost:5173'],
  });
  assert.throws(() => getRuntimeConfig({ ...localEnv, DATABASE_URL: 'postgresql://user:pass@db.example.com/crustos_v2' }), /restricted to the local/);
  assert.throws(() => getRuntimeConfig({ ...localEnv, DATABASE_URL: 'postgresql://user:pass@localhost/crustos_v2_acceptance_test_123456789abc' }), /restricted to the local/);
  assert.throws(() => getRuntimeConfig({ ...localEnv, DATABASE_URL: 'postgresql://user:pass@localhost/crustos_v2?host=%2Fcloudsql%2Fproject%3Aregion%3Ainstance' }), /restricted to the local/);
});

test('production runtime accepts hosted PostgreSQL, binds all interfaces, and uses PORT', () => {
  const runtime = getRuntimeConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://app:pass@postgres.example.com:5432/crustos?sslmode=require',
    JWT_SECRET: secret,
    FRONTEND_ORIGIN: 'https://app.crustos.example,https://admin.crustos.example',
    PORT: '8080',
    HOST: '127.0.0.1',
  });
  assert.equal(runtime.isProduction, true);
  assert.equal(runtime.databaseName, 'crustos');
  assert.equal(runtime.host, '0.0.0.0');
  assert.equal(runtime.port, 8080);
  assert.deepEqual(runtime.frontendOrigins, ['https://app.crustos.example', 'https://admin.crustos.example']);
});

test('production runtime accepts a Cloud SQL Unix socket URL and rejects insecure startup settings', () => {
  const socketUrl = 'postgresql://app:pass@localhost/crustos?host=%2Fcloudsql%2Fproject%3Aregion%3Ainstance';
  assert.equal(getRuntimeConfig({
    NODE_ENV: 'production', DATABASE_URL: socketUrl, JWT_SECRET: secret, FRONTEND_ORIGIN: 'https://app.crustos.example', PORT: '8080',
  }).host, '0.0.0.0');
  assert.throws(() => getRuntimeConfig({ ...localEnv, NODE_ENV: 'production', FRONTEND_ORIGIN: 'http://app.crustos.example' }), /exact HTTPS origins/);
  assert.throws(() => getRuntimeConfig({ ...localEnv, NODE_ENV: 'production', JWT_SECRET: 'replace-with-at-least-32-random-characters', FRONTEND_ORIGIN: 'https://app.crustos.example' }), /JWT_SECRET/);
  assert.throws(() => getRuntimeConfig({ ...localEnv, NODE_ENV: 'production', PORT: '0', FRONTEND_ORIGIN: 'https://app.crustos.example' }), /PORT/);
});

test('frontend CORS origins are trimmed and empty entries are removed', () => {
  assert.deepEqual(frontendOrigins({ FRONTEND_ORIGIN: ' https://app.example, ,https://admin.example ' }), [
    'https://app.example',
    'https://admin.example',
  ]);
});
