import { z } from 'zod';
import { RewardDistributionType, rewardDistributionTypeSchema } from './rewardDistributionType.js';
import {
  TokenDistributionRecipient,
  defaultTokenDistributionRecipient,
  tokenDistributionRecipientSchema
} from './tokenDistributionRecipient.js';

export interface TokenPerpetualDistributionV0 {
  distributionType: RewardDistributionType;
  distributionRecipient: TokenDistributionRecipient;
}

export const tokenPerpetualDistributionV0Schema = z
  .object({
    distributionType: rewardDistributionTypeSchema,
    distributionRecipient: tokenDistributionRecipientSchema.default(defaultTokenDistributionRecipient())
  })
  .transform((value) => ({
    distributionType: value.distributionType,
    distributionRecipient: value.distributionRecipient
  } satisfies TokenPerpetualDistributionV0));
