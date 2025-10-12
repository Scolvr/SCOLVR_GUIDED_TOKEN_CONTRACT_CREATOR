import { z } from 'zod';
import { Identifier, identifierSchema } from './shared.js';

export type TokenDistributionRecipient =
  | { kind: 'ContractOwner' }
  | { kind: 'Identity'; identity: Identifier }
  | { kind: 'EvonodesByParticipation' };

const contractOwnerSchema = z.object({ kind: z.literal('ContractOwner') });
const identityRecipientSchema = z.object({ kind: z.literal('Identity'), identity: identifierSchema });
const evonodesSchema = z.object({ kind: z.literal('EvonodesByParticipation') });

export const tokenDistributionRecipientSchema = z.discriminatedUnion('kind', [
  contractOwnerSchema,
  identityRecipientSchema,
  evonodesSchema
]);

export function defaultTokenDistributionRecipient(): TokenDistributionRecipient {
  return { kind: 'ContractOwner' };
}
