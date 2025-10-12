import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { chunkForQR, decodeChunk } from '../src/utils/chunkForQR.js';

const decodeData = (encoded: string) => decodeChunk(encoded);

describe('chunkForQR', () => {
  test('chunks are base64url payloads that include headers', () => {
    const input = 'Hello Dash Platform';
    const result = chunkForQR(input, 5);
    expect(result.totalParts).toBe(result.parts.length);

    result.parts.forEach((part, index) => {
      const decoded = decodeData(part.data);
      expect(decoded.header.seq).toBe(index + 1);
      expect(decoded.header.total).toBe(result.totalParts);
      expect(decoded.data.length).toBeGreaterThan(0);
    });
  });

  test('property: recombining decoded payloads reproduces original string', () => {
    fc.assert(
      fc.property(fc.unicodeString(), fc.integer({ min: 4, max: 1024 }), (value, maxChars) => {
        const result = chunkForQR(value, maxChars);
        const reconstructed = result.parts
          .map((part) => decodeData(part.data))
          .sort((a, b) => a.header.seq - b.header.seq)
          .map(({ data }) => data)
          .join('');
        expect(reconstructed).toBe(value);
      }),
      { numRuns: 100 }
    );
  });

  test('property: chunk byte length never exceeds maxChars', () => {
    fc.assert(
      fc.property(fc.unicodeString(), fc.integer({ min: 4, max: 1024 }), (value, maxChars) => {
        const referred = chunkForQR(value, maxChars);
        const decoded = referred.parts.map((part) => decodeData(part.data));
        decoded.forEach(({ data }) => {
          const bytes = Buffer.byteLength(data, 'utf8');
          expect(bytes).toBeLessThanOrEqual(maxChars);
        });
      }),
      { numRuns: 50 }
    );
  });
});
