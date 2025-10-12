import { z } from 'zod';
import {
  tokenConfigurationV0Schema,
  TokenConfigurationV0
} from '../contracts/tokenConfigurationV0.js';
import { distributionFunctionSchema } from '../contracts/distributionFunction.js';
import { tokenDistributionRulesV0Schema } from '../contracts/tokenDistributionRulesV0.js';
import { tokenAmountSchema } from '../contracts/shared.js';
import { changeControlRulesV0Schema } from '../contracts/changeControlRulesV0.js';

const registrationMethodSchema = z.enum(['mobile', 'det', 'self']);

export const tokenConfigurationSchema = tokenConfigurationV0Schema;

export type Method = z.infer<typeof registrationMethodSchema>;

export const payloadRequestSchema = z.object({
  tokenName: z
    .string()
    .min(2)
    .max(64)
    .transform((value, ctx) => {
      const trimmed = value.trim();
      if (trimmed.length !== value.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Token name must not include leading or trailing whitespace'
        });
        return z.NEVER;
      }
      return trimmed;
    }),
  config: tokenConfigurationSchema,
  method: registrationMethodSchema
});

export type PayloadRequest = z.infer<typeof payloadRequestSchema>;

export interface NormalizedPayload {
  id: string;
  tokenName: string;
  method: Method;
  configuration: TokenConfigurationV0;
  createdAt: string;
  version: 0;
}

export { distributionFunctionSchema, registrationMethodSchema, tokenAmountSchema };
export const distributionRulesSchema = tokenDistributionRulesV0Schema;
export const changeControlRulesSchema = changeControlRulesV0Schema;
export type { TokenConfigurationV0 };
