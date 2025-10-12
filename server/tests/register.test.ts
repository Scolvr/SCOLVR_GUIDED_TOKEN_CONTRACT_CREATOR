import { describe, expect, test } from 'vitest';
import { selfRegister, DetPayload } from '../src/register.js';
import { sampleTokenConfiguration } from './fixtures.js';

function buildDetPayload(overrides: Partial<DetPayload> = {}): DetPayload {
  const basePayload: DetPayload = {
    version: 0,
    token: {
      name: 'Mega Awesome Token',
      configuration: sampleTokenConfiguration
    },
    meta: {
      createdAt: '2024-01-01T00:00:00.000Z',
      id: 'mega-awesome-token',
      source: 'Dash Token Wizard v0'
    }
  };
  return {
    ...basePayload,
    ...overrides,
    token: {
      ...basePayload.token,
      ...(overrides.token ?? {}),
      configuration: overrides.token?.configuration ?? basePayload.token.configuration
    },
    meta: {
      ...basePayload.meta,
      ...(overrides.meta ?? {})
    }
  };
}

describe('selfRegister stub', () => {
  test('returns deterministic tx id for valid payloads', async () => {
    const payload = buildDetPayload();
    const first = await selfRegister(payload);
    const second = await selfRegister(payload);

    expect(first.status).toBe('broadcasted');
    expect(first.txId).toMatch(/^tx_[a-f0-9]{24}$/);
    expect(first.txId).toBe(second.txId);
  });

  test('fails when maxSupply is less than baseSupply', async () => {
    const invalidConfig = {
      ...sampleTokenConfiguration,
      maxSupply: '999'
    };
    const payload = buildDetPayload({
      token: {
        name: 'Invalid Token',
        configuration: invalidConfig
      }
    });

    const result = await selfRegister(payload);
    expect(result.status).toBe('failed');
    expect(result.error).toBe('maxSupply cannot be less than baseSupply');
    expect(result.txId).toBe('');
  });
});
