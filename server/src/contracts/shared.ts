import { z } from 'zod';

export const identifierSchema = z
  .string()
  .trim()
  .min(1, { message: 'Identifier must be at least 1 character long.' })
  .max(128, { message: 'Identifier must be 128 characters or fewer.' });

export type Identifier = z.infer<typeof identifierSchema>;

export const tokenAmountSchema = z
  .union([
    z
      .string()
      .trim()
      .regex(/^(0|[1-9]\d*)$/, { message: 'Token amount must be a non-negative integer.' }),
    z.number().int().nonnegative()
  ])
  .transform((value) => {
    const normalized = typeof value === 'number' ? value.toString(10) : value;
    return normalized.replace(/^0+(?=\d)/, '') || '0';
  });

export type TokenAmount = z.infer<typeof tokenAmountSchema>;

export const timestampMillisSchema = z
  .union([
    z
      .string()
      .trim()
      .regex(/^(0|[1-9]\d*)$/, { message: 'Timestamp must be a non-negative integer.' }),
    z.number().int().nonnegative()
  ])
  .transform((value) => (typeof value === 'number' ? value : Number.parseInt(value, 10)))
  .refine((value) => Number.isFinite(value) && value >= 0, {
    message: 'Timestamp must be a non-negative integer.'
  });

export type TimestampMillis = z.infer<typeof timestampMillisSchema>;

export const blockHeightIntervalSchema = z.object({
  intervalBlocks: z.number().int().min(1, { message: 'Interval must be at least 1 block.' }),
  startHeight: z.number().int().nonnegative().optional()
});

export type BlockHeightInterval = z.infer<typeof blockHeightIntervalSchema>;

export const timestampMillisIntervalSchema = z.object({
  intervalMillis: z.number().int().min(1, { message: 'Interval must be at least 1 millisecond.' }),
  startTimestampMillis: z.number().int().nonnegative().optional()
});

export type TimestampMillisInterval = z.infer<typeof timestampMillisIntervalSchema>;

export const epochIntervalSchema = z.object({
  intervalEpochs: z.number().int().min(1, { message: 'Interval must be at least 1 epoch.' }),
  startEpoch: z.number().int().nonnegative().optional()
});

export type EpochInterval = z.infer<typeof epochIntervalSchema>;

export const groupContractPositionSchema = z.object({
  contractId: identifierSchema,
  position: z.number().int().min(0).max(65535)
});

export type GroupContractPosition = z.infer<typeof groupContractPositionSchema>;
