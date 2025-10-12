import { z } from 'zod';
import { GroupContractPosition, groupContractPositionSchema, Identifier, identifierSchema } from './shared.js';

export type AuthorizedActionTakers =
  | { kind: 'NoOne' }
  | { kind: 'ContractOwner' }
  | { kind: 'Identity'; identity: Identifier }
  | { kind: 'MainGroup' }
  | { kind: 'Group'; group: GroupContractPosition };

const noOneSchema = z.object({ kind: z.literal('NoOne') });
const contractOwnerSchema = z.object({ kind: z.literal('ContractOwner') });
const identitySchema = z.object({ kind: z.literal('Identity'), identity: identifierSchema });
const mainGroupSchema = z.object({ kind: z.literal('MainGroup') });
const groupSchema = z.object({ kind: z.literal('Group'), group: groupContractPositionSchema });

export const authorizedActionTakersSchema = z.discriminatedUnion('kind', [
  noOneSchema,
  contractOwnerSchema,
  identitySchema,
  mainGroupSchema,
  groupSchema
]);

export function defaultAuthorizedActionTakers(): AuthorizedActionTakers {
  return { kind: 'NoOne' };
}
