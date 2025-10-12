import request from 'supertest';
import { describe, expect, beforeEach, test } from 'vitest';
import { app } from '../src/server.js';
import { clearPayloads } from '../src/store.js';
import { sampleTokenConfiguration } from './fixtures.js';

describe('API endpoints', () => {
  beforeEach(() => {
    clearPayloads();
  });

  test('creates payload, streams QR parts, returns DET payload, and self-registers', async () => {
    const tokenName = 'Mega Awesome Token';

    const createResponse = await request(app)
      .post('/api/payload')
      .send({
        tokenName,
        method: 'self',
        config: sampleTokenConfiguration
      })
      .expect(201);

    const payloadId = createResponse.body.id;
    expect(payloadId).toBe('mega-awesome-token');

    const detResponse = await request(app).get(`/api/payload/${payloadId}/det`).expect(200);
    expect(detResponse.body.version).toBe(0);
    expect(detResponse.body.token.name).toBe(tokenName);
    expect(detResponse.body.token.configuration.marketplaceRules.tradeMode).toBe('NotTradeable');
    expect(detResponse.body.meta.source).toBe('Dash Token Wizard v0');
    expect(detResponse.text.startsWith('{"version":0,"token"')).toBe(true);

    const qrResponse = await request(app)
      .get(`/api/payload/${payloadId}/qrs`)
      .query({ maxChars: 120 })
      .expect(200);

    expect(qrResponse.body.id).toBe(payloadId);
    expect(qrResponse.body.totalParts).toBeGreaterThan(0);
    expect(Array.isArray(qrResponse.body.parts)).toBe(true);
    expect(qrResponse.body.parts[0]).toHaveProperty('seq', 1);
    expect(qrResponse.body.parts[0]).toHaveProperty('data');

    const registerResponse = await request(app)
      .post('/api/register/self')
      .send({ id: payloadId })
      .expect(200);

    expect(registerResponse.body.result.status).toBe('submitted');
    expect(registerResponse.body.result.txId).toContain(payloadId);
  });
});
