import { describe, expect, test } from 'vitest';
import { chunkString } from '../src/utils/chunk.js';

describe('chunkString', () => {
  test('splits strings into the expected number of parts', () => {
    const data = 'abcdef';
    const chunks = chunkString(data, 2);
    expect(chunks).toEqual(['ab', 'cd', 'ef']);
  });

  test('throws when maxChars is zero or negative', () => {
    expect(() => chunkString('data', 0)).toThrow('maxChars must be greater than zero');
  });
});
