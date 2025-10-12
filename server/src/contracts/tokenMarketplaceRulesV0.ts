import { z } from 'zod';
import {
  ChangeControlRulesV0,
  changeControlRulesV0Schema,
  defaultChangeControlRules
} from './changeControlRulesV0.js';

export type TokenTradeMode = 'NotTradeable';

export interface TokenMarketplaceRulesV0 {
  tradeMode: TokenTradeMode;
  tradeModeChangeRules: ChangeControlRulesV0;
}

export const tokenMarketplaceRulesV0Schema = z
  .object({
    tradeMode: z.literal('NotTradeable').default('NotTradeable'),
    tradeModeChangeRules: changeControlRulesV0Schema.default(defaultChangeControlRules())
  })
  .transform((value) => ({
    tradeMode: value.tradeMode,
    tradeModeChangeRules: value.tradeModeChangeRules
  } satisfies TokenMarketplaceRulesV0));

export function defaultTokenMarketplaceRules(): TokenMarketplaceRulesV0 {
  return {
    tradeMode: 'NotTradeable',
    tradeModeChangeRules: defaultChangeControlRules()
  };
}
