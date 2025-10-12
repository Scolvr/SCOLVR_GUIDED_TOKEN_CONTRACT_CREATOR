import { NormalizedPayload } from './schemas/tokenConfig.js';

const payloadStore = new Map<string, NormalizedPayload>();

export function savePayload(payload: NormalizedPayload): void {
  payloadStore.set(payload.id, payload);
}

export function getPayload(id: string): NormalizedPayload | undefined {
  return payloadStore.get(id);
}

export function clearPayloads(): void {
  payloadStore.clear();
}

export { payloadStore };
