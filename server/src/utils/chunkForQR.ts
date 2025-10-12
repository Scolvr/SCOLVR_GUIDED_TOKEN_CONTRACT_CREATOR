import { createHash } from 'node:crypto';

const encoder = new TextEncoder();

function base64UrlEncode(source: string): string {
  return Buffer.from(source, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function generateId(input: string): string {
  return createHash('sha1').update(input).digest('hex').slice(0, 12);
}

function computeChecksum(data: string): string {
  return createHash('sha1').update(data).digest('hex').slice(0, 8);
}

function splitByUtf8Length(input: string, maxBytes: number): string[] {
  if (maxBytes <= 0) {
    throw new Error('maxChars must be greater than zero');
  }

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const char of input) {
    const charBytes = encoder.encode(char).length;
    if (charBytes > maxBytes) {
      if (currentBytes > 0) {
        chunks.push(current);
        current = '';
        currentBytes = 0;
      }
      chunks.push(char);
      continue;
    }

    if (currentBytes + charBytes > maxBytes && current) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }

    current += char;
    currentBytes += charBytes;

    if (currentBytes === maxBytes) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
  }

  if (current) {
    chunks.push(current);
  }

  if (chunks.length === 0) {
    chunks.push('');
  }

  return chunks;
}

export interface ChunkForQrPart {
  seq: number;
  data: string;
}

export interface ChunkForQrResult {
  totalParts: number;
  parts: ChunkForQrPart[];
}

export function chunkForQR(input: string, maxChars = 800): ChunkForQrResult {
  const id = generateId(input);
  const segments = splitByUtf8Length(input, maxChars);
  const total = segments.length;

  const parts = segments.map((segment, index) => {
    const seq = index + 1;
    const checksum = computeChecksum(segment);
    const payload = {
      header: {
        id,
        seq,
        total,
        checksum
      },
      data: segment
    };
    const encoded = base64UrlEncode(JSON.stringify(payload));
    return {
      seq,
      data: encoded
    };
  });

  return {
    totalParts: total,
    parts
  };
}

export function decodeChunk(encoded: string): { header: { id: string; seq: number; total: number; checksum: string }; data: string } {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const paddingNeeded = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(paddingNeeded);
  const json = Buffer.from(base64, 'base64').toString('utf8');
  return JSON.parse(json);
}
