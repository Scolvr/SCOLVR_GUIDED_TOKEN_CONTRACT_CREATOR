import { z } from 'zod';
import { Identifier, identifierSchema } from './shared.js';
import {
  ChangeControlRulesV0,
  changeControlRulesV0Schema,
  defaultChangeControlRules
} from './changeControlRulesV0.js';
import { TokenPerpetualDistributionV0, tokenPerpetualDistributionV0Schema } from './tokenPerpetualDistributionV0.js';
import {
  TokenPreProgrammedDistributionV0,
  tokenPreProgrammedDistributionV0Schema
} from './tokenPreProgrammedDistributionV0.js';

export interface TokenDistributionRulesV0 {
  perpetualDistribution: TokenPerpetualDistributionV0 | null;
  perpetualDistributionRules: ChangeControlRulesV0;
  preProgrammedDistribution: TokenPreProgrammedDistributionV0 | null;
  newTokensDestinationIdentity: Identifier | null;
  newTokensDestinationIdentityRules: ChangeControlRulesV0;
  mintingAllowChoosingDestination: boolean;
  mintingAllowChoosingDestinationRules: ChangeControlRulesV0;
  changeDirectPurchasePricingRules: ChangeControlRulesV0;
}

export const tokenDistributionRulesV0Schema = z
  .object({
    perpetualDistribution: tokenPerpetualDistributionV0Schema.nullish(),
    perpetualDistributionRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    preProgrammedDistribution: tokenPreProgrammedDistributionV0Schema.nullish(),
    newTokensDestinationIdentity: identifierSchema.nullish(),
    newTokensDestinationIdentityRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    mintingAllowChoosingDestination: z.boolean().default(false),
    mintingAllowChoosingDestinationRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    changeDirectPurchasePricingRules: changeControlRulesV0Schema.default(defaultChangeControlRules())
  })
  .transform((value) => ({
    perpetualDistribution: value.perpetualDistribution ?? null,
    perpetualDistributionRules: value.perpetualDistributionRules,
    preProgrammedDistribution: value.preProgrammedDistribution ?? null,
    newTokensDestinationIdentity: value.newTokensDestinationIdentity ?? null,
    newTokensDestinationIdentityRules: value.newTokensDestinationIdentityRules,
    mintingAllowChoosingDestination: value.mintingAllowChoosingDestination,
    mintingAllowChoosingDestinationRules: value.mintingAllowChoosingDestinationRules,
    changeDirectPurchasePricingRules: value.changeDirectPurchasePricingRules
  } satisfies TokenDistributionRulesV0));

export function defaultTokenDistributionRules(): TokenDistributionRulesV0 {
  return {
    perpetualDistribution: null,
    perpetualDistributionRules: defaultChangeControlRules(),
    preProgrammedDistribution: null,
    newTokensDestinationIdentity: null,
    newTokensDestinationIdentityRules: defaultChangeControlRules(),
    mintingAllowChoosingDestination: false,
    mintingAllowChoosingDestinationRules: defaultChangeControlRules(),
    changeDirectPurchasePricingRules: defaultChangeControlRules()
  };
}
