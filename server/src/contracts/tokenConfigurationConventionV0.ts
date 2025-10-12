import { z } from 'zod';
import {
  TokenConfigurationLocalizationV0,
  tokenConfigurationLocalizationSchema
} from './tokenLocalization.js';

const languageCodePattern = /^[a-z]{2}$/;
const DEFAULT_DECIMALS = 8;

export interface TokenConfigurationConventionV0 {
  localizations: Record<string, TokenConfigurationLocalizationV0>;
  decimals: number;
}

export const tokenConfigurationConventionV0Schema = z
  .object({
    localizations: z
      .record(tokenConfigurationLocalizationSchema)
      .default({})
      .superRefine((localizations, ctx) => {
        const entries = Object.entries(localizations);
        if (entries.length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Add at least one localization.'
          });
          return;
        }
        entries.forEach(([code]) => {
          if (!languageCodePattern.test(code)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Language code must be a 2-letter lowercase ISO 639-1 value.',
              path: [code]
            });
          }
        });
      }),
    decimals: z
      .number({ invalid_type_error: 'Decimals must be a whole number between 0 and 18.' })
      .int()
      .min(0, { message: 'Decimals must be 0 or greater.' })
      .max(18, { message: 'Decimals must be 18 or fewer.' })
      .default(DEFAULT_DECIMALS)
  })
  .transform((value) => ({
    localizations: value.localizations,
    decimals: value.decimals
  } satisfies TokenConfigurationConventionV0));

export function defaultTokenConfigurationConvention(): TokenConfigurationConventionV0 {
  return {
    localizations: {},
    decimals: DEFAULT_DECIMALS
  };
}
