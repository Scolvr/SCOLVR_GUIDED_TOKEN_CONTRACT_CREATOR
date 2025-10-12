import { z } from 'zod';

const trimmedNonEmptyString = z
  .string()
  .trim()
  .min(1, { message: 'Enter a value.' });

export interface TokenConfigurationLocalizationV0 {
  should_capitalize?: boolean;
  singular_form: string;
  plural_form: string;
}

export const tokenConfigurationLocalizationSchema = z.object({
  should_capitalize: z.boolean().optional(),
  singular_form: trimmedNonEmptyString,
  plural_form: trimmedNonEmptyString
});
