import { z } from 'zod';
import {
  ChangeControlRulesV0,
  changeControlRulesV0Schema,
  defaultChangeControlRules,
  defaultContractOwnerChangeControlRules
} from './changeControlRulesV0.js';
import {
  AuthorizedActionTakers,
  authorizedActionTakersSchema,
  defaultAuthorizedActionTakers
} from './authorizedActionTakers.js';
import { GroupContractPosition, TokenAmount, groupContractPositionSchema, tokenAmountSchema } from './shared.js';
import {
  TokenConfigurationConventionV0,
  defaultTokenConfigurationConvention,
  tokenConfigurationConventionV0Schema
} from './tokenConfigurationConventionV0.js';
import {
  TokenKeepsHistoryRulesV0,
  defaultTokenKeepsHistoryRules,
  tokenKeepsHistoryRulesV0Schema
} from './tokenKeepsHistoryRulesV0.js';
import {
  TokenDistributionRulesV0,
  defaultTokenDistributionRules,
  tokenDistributionRulesV0Schema
} from './tokenDistributionRulesV0.js';
import {
  TokenMarketplaceRulesV0,
  defaultTokenMarketplaceRules,
  tokenMarketplaceRulesV0Schema
} from './tokenMarketplaceRulesV0.js';

export interface TokenConfigurationV0 {
  conventions: TokenConfigurationConventionV0;
  conventionsChangeRules: ChangeControlRulesV0;
  baseSupply: TokenAmount;
  maxSupply: TokenAmount | null;
  keepsHistory: TokenKeepsHistoryRulesV0;
  startAsPaused: boolean;
  allowTransferToFrozenBalance: boolean;
  maxSupplyChangeRules: ChangeControlRulesV0;
  distributionRules: TokenDistributionRulesV0;
  marketplaceRules: TokenMarketplaceRulesV0;
  manualMintingRules: ChangeControlRulesV0;
  manualBurningRules: ChangeControlRulesV0;
  freezeRules: ChangeControlRulesV0;
  unfreezeRules: ChangeControlRulesV0;
  destroyFrozenFundsRules: ChangeControlRulesV0;
  emergencyActionRules: ChangeControlRulesV0;
  mainControlGroup: GroupContractPosition | null;
  mainControlGroupCanBeModified: AuthorizedActionTakers;
  description: string | null;
}

const descriptionSchema = z
  .string()
  .trim()
  .max(2048, { message: 'Description must be 2048 characters or fewer.' })
  .optional();

export const tokenConfigurationV0Schema = z
  .object({
    conventions: tokenConfigurationConventionV0Schema.default(defaultTokenConfigurationConvention()),
    conventionsChangeRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    baseSupply: tokenAmountSchema.default('0'),
    maxSupply: tokenAmountSchema.nullish(),
    keepsHistory: tokenKeepsHistoryRulesV0Schema.default(defaultTokenKeepsHistoryRules()),
    startAsPaused: z.boolean().default(false),
    allowTransferToFrozenBalance: z.boolean().default(false),
    maxSupplyChangeRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    distributionRules: tokenDistributionRulesV0Schema.default(defaultTokenDistributionRules()),
    marketplaceRules: tokenMarketplaceRulesV0Schema.default(defaultTokenMarketplaceRules()),
    manualMintingRules: changeControlRulesV0Schema.default(defaultContractOwnerChangeControlRules()),
    manualBurningRules: changeControlRulesV0Schema.default(defaultContractOwnerChangeControlRules()),
    freezeRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    unfreezeRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    destroyFrozenFundsRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    emergencyActionRules: changeControlRulesV0Schema.default(defaultChangeControlRules()),
    mainControlGroup: groupContractPositionSchema.nullish(),
    mainControlGroupCanBeModified: authorizedActionTakersSchema.default(defaultAuthorizedActionTakers()),
    description: descriptionSchema
  })
  .superRefine((value, ctx) => {
    try {
      const base = BigInt(value.baseSupply);
      if (value.maxSupply !== undefined && value.maxSupply !== null) {
        const max = BigInt(value.maxSupply);
        if (max < base) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Max supply must be greater than or equal to base supply.',
            path: ['maxSupply']
          });
        }
      }
    } catch (_error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Base supply must be a non-negative integer string.',
        path: ['baseSupply']
      });
    }
    if (value.description && value.description.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Description must not be empty string.',
        path: ['description']
      });
    }
  })
  .transform((value) => ({
    conventions: value.conventions,
    conventionsChangeRules: value.conventionsChangeRules,
    baseSupply: value.baseSupply,
    maxSupply: value.maxSupply ?? null,
    keepsHistory: value.keepsHistory,
    startAsPaused: value.startAsPaused,
    allowTransferToFrozenBalance: value.allowTransferToFrozenBalance,
    maxSupplyChangeRules: value.maxSupplyChangeRules,
    distributionRules: value.distributionRules,
    marketplaceRules: value.marketplaceRules,
    manualMintingRules: value.manualMintingRules,
    manualBurningRules: value.manualBurningRules,
    freezeRules: value.freezeRules,
    unfreezeRules: value.unfreezeRules,
    destroyFrozenFundsRules: value.destroyFrozenFundsRules,
    emergencyActionRules: value.emergencyActionRules,
    mainControlGroup: value.mainControlGroup ?? null,
    mainControlGroupCanBeModified: value.mainControlGroupCanBeModified,
    description: typeof value.description === 'string' ? value.description : null
  } satisfies TokenConfigurationV0));

export function createDefaultTokenConfiguration(): TokenConfigurationV0 {
  return {
    conventions: defaultTokenConfigurationConvention(),
    conventionsChangeRules: defaultChangeControlRules(),
    baseSupply: '0',
    maxSupply: null,
    keepsHistory: defaultTokenKeepsHistoryRules(),
    startAsPaused: false,
    allowTransferToFrozenBalance: false,
    maxSupplyChangeRules: defaultChangeControlRules(),
    distributionRules: defaultTokenDistributionRules(),
    marketplaceRules: defaultTokenMarketplaceRules(),
    manualMintingRules: defaultContractOwnerChangeControlRules(),
    manualBurningRules: defaultContractOwnerChangeControlRules(),
    freezeRules: defaultChangeControlRules(),
    unfreezeRules: defaultChangeControlRules(),
    destroyFrozenFundsRules: defaultChangeControlRules(),
    emergencyActionRules: defaultChangeControlRules(),
    mainControlGroup: null,
    mainControlGroupCanBeModified: defaultAuthorizedActionTakers(),
    description: null
  };
}
