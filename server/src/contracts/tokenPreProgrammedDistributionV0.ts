import { z } from 'zod';
import { Identifier, TokenAmount, identifierSchema, tokenAmountSchema, timestampMillisSchema } from './shared.js';

export interface TokenPreProgrammedDistributionAllocation {
  identity: Identifier;
  amount: TokenAmount;
}

export interface TokenPreProgrammedDistributionEntry {
  timestampMillis: number;
  allocations: TokenPreProgrammedDistributionAllocation[];
}

export interface TokenPreProgrammedDistributionV0 {
  distributions: TokenPreProgrammedDistributionEntry[];
}

const positiveTokenAmountSchema = tokenAmountSchema.refine((value) => BigInt(value) > 0n, {
  message: 'Distribution amounts must be greater than zero.'
});

const allocationSchema = z.object({
  identity: identifierSchema,
  amount: positiveTokenAmountSchema
});

const entrySchema = z.object({
  timestampMillis: timestampMillisSchema,
  allocations: z.array(allocationSchema).min(1)
});

export const tokenPreProgrammedDistributionV0Schema = z
  .object({
    distributions: z.array(entrySchema).min(1)
  })
  .transform((value) => ({
    distributions: value.distributions.map((entry) => ({
      timestampMillis: entry.timestampMillis,
      allocations: entry.allocations.map((allocation) => ({
        identity: allocation.identity,
        amount: allocation.amount
      }))
    }))
  } satisfies TokenPreProgrammedDistributionV0));
