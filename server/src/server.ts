import express, { Request, Response } from 'express';
import {
  NormalizedPayload,
  payloadRequestSchema,
  tokenConfigurationSchema
} from './schemas/tokenConfig.js';
import { slugifyTokenName } from './utils/slug.js';
import { chunkString } from './utils/chunk.js';
import { getPayload, savePayload } from './store.js';
import { selfRegister } from './selfRegister.js';
import { stableStringify } from './utils/stableJson.js';
import { stepValidationRequestSchema, validateStep } from './validator.js';

const app = express();
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');

  const acceptHeader = req.headers.accept;
  if (typeof acceptHeader === 'string' && acceptHeader.includes('text/html')) {
    res.setHeader('Clear-Site-Data', '"cache", "storage"');
  }

  next();
});

app.post('/api/validate', (req: Request, res: Response) => {
  const parseResult = stepValidationRequestSchema.safeParse(req.body);
  if (!parseResult.success) {
    const reasons = parseResult.error.issues.map((issue) => {
      if (issue.path[0] === 'stepId') {
        return 'Invalid or missing step identifier.';
      }
      if (issue.path[0] === 'payload') {
        return 'Missing payload for validation.';
      }
      return issue.message;
    });
    return res.status(400).json({ validity: 'invalid', reasons: Array.from(new Set(reasons)) });
  }

  if (typeof parseResult.data.payload === 'undefined') {
    return res.status(400).json({ validity: 'invalid', reasons: ['Missing payload for validation.'] });
  }

  const result = validateStep(parseResult.data);
  return res.json(result);
});

function buildNormalizedPayload(data: { tokenName: string; method: NormalizedPayload['method']; configuration: NormalizedPayload['configuration']; }): NormalizedPayload {
  return {
    id: slugifyTokenName(data.tokenName),
    tokenName: data.tokenName,
    method: data.method,
    configuration: data.configuration,
    createdAt: new Date().toISOString(),
    version: 0
  };
}

app.post('/api/payload', (req: Request, res: Response) => {
  const parseResult = payloadRequestSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ errors: parseResult.error.format() });
  }

  const { tokenName, config, method } = parseResult.data;
  const normalizedConfigResult = tokenConfigurationSchema.safeParse(config);
  if (!normalizedConfigResult.success) {
    return res.status(400).json({ errors: normalizedConfigResult.error.format() });
  }

  const payload = buildNormalizedPayload({
    tokenName,
    method,
    configuration: normalizedConfigResult.data
  });

  savePayload(payload);
  return res.status(201).json(payload);
});

app.get('/api/payload/:id/qrs', (req: Request, res: Response) => {
  const { id } = req.params;
  const payload = getPayload(id);
  if (!payload) {
    return res.status(404).json({ error: 'Payload not found' });
  }

  const maxCharsParam = req.query.maxChars;
  const maxChars = typeof maxCharsParam === 'string' ? parseInt(maxCharsParam, 10) : 800;
  if (!Number.isFinite(maxChars) || maxChars <= 0) {
    return res.status(400).json({ error: 'maxChars must be a positive integer' });
  }

  const serialized = JSON.stringify(payload);
  const parts = chunkString(serialized, maxChars).map((data, index, array) => ({
    seq: index + 1,
    data,
    total: array.length
  }));

  return res.json({
    id: payload.id,
    totalParts: parts.length,
    parts: parts.map(({ seq, data }) => ({ seq, data }))
  });
});

app.get('/api/payload/:id/det', (req: Request, res: Response) => {
  const { id } = req.params;
  const payload = getPayload(id);
  if (!payload) {
    return res.status(404).json({ error: 'Payload not found' });
  }

  const detPayload = {
    version: 0,
    token: {
      name: payload.tokenName,
      configuration: payload.configuration
    },
    meta: {
      createdAt: payload.createdAt,
      id: payload.id,
      source: 'Dash Token Wizard v0'
    }
  } as const;

  return res
    .type('application/json')
    .send(stableStringify(detPayload, ['version', 'token', 'meta']));
});

app.post('/api/register/self', async (req: Request, res: Response) => {
  const { id } = req.body || {};
  if (typeof id !== 'string' || id.trim().length === 0) {
    return res.status(400).json({ error: 'id is required' });
  }

  const payload = getPayload(id);
  if (!payload) {
    return res.status(404).json({ error: 'Payload not found' });
  }

  if (payload.method !== 'self') {
    return res.status(400).json({ error: 'Payload method is not self-registration' });
  }

  try {
    const result = await selfRegister(payload);
    return res.json({ id, result });
  } catch (error) {
    return res.status(500).json({ error: (error as Error).message });
  }
});

export { app };
