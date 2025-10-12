import { createHash } from 'node:crypto';
import { TokenConfigurationV0 } from './schemas/tokenConfig.js';
import { stableStringify } from './utils/stableJson.js';

export interface DetPayload {
  version: number;
  token: {
    name: string;
    configuration: TokenConfigurationV0;
  };
  meta: {
    createdAt: string;
    id: string;
    source: string;
  };
}

export interface SelfRegisterResult {
  txId: string;
  status: 'broadcasted' | 'failed';
  error?: string;
}

function maxSupplyConstraintViolated(configuration: TokenConfigurationV0): boolean {
  if (!configuration.maxSupply) {
    return false;
  }

  const baseSupply = BigInt(configuration.baseSupply);
  const maxSupply = BigInt(configuration.maxSupply);
  return maxSupply < baseSupply;
}

function deterministicTxId(payload: DetPayload): string {
  const serialized = stableStringify(payload, ['version', 'token', 'meta']);
  const hash = createHash('sha1').update(serialized).digest('hex');
  return `tx_${hash.slice(0, 24)}`;
}

export async function selfRegister(detPayload: DetPayload): Promise<SelfRegisterResult> {
  if (maxSupplyConstraintViolated(detPayload.token.configuration)) {
    return {
      txId: '',
      status: 'failed',
      error: 'maxSupply cannot be less than baseSupply'
    };
  }

  return {
    txId: deterministicTxId(detPayload),
    status: 'broadcasted'
  };
}
