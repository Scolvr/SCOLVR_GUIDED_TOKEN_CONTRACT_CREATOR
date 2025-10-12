import { z } from 'zod';

export interface TokenKeepsHistoryRulesV0 {
  keepsTransferHistory: boolean;
  keepsFreezingHistory: boolean;
  keepsMintingHistory: boolean;
  keepsBurningHistory: boolean;
  keepsDirectPricingHistory: boolean;
  keepsDirectPurchaseHistory: boolean;
}

export const tokenKeepsHistoryRulesV0Schema = z
  .object({
    keepsTransferHistory: z.boolean().default(true),
    keepsFreezingHistory: z.boolean().default(true),
    keepsMintingHistory: z.boolean().default(true),
    keepsBurningHistory: z.boolean().default(true),
    keepsDirectPricingHistory: z.boolean().default(true),
    keepsDirectPurchaseHistory: z.boolean().default(true)
  })
  .transform((value) => ({
    keepsTransferHistory: value.keepsTransferHistory,
    keepsFreezingHistory: value.keepsFreezingHistory,
    keepsMintingHistory: value.keepsMintingHistory,
    keepsBurningHistory: value.keepsBurningHistory,
    keepsDirectPricingHistory: value.keepsDirectPricingHistory,
    keepsDirectPurchaseHistory: value.keepsDirectPurchaseHistory
  } satisfies TokenKeepsHistoryRulesV0));

export function defaultTokenKeepsHistoryRules(): TokenKeepsHistoryRulesV0 {
  return {
    keepsTransferHistory: true,
    keepsFreezingHistory: true,
    keepsMintingHistory: true,
    keepsBurningHistory: true,
    keepsDirectPricingHistory: true,
    keepsDirectPurchaseHistory: true
  };
}
