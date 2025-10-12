import { z } from 'zod';
import { TokenAmount, tokenAmountSchema } from './shared.js';

export type FixedAmountDistribution = { type: 'FixedAmount'; amount: TokenAmount };
export type RandomDistribution = { type: 'Random'; min: TokenAmount; max: TokenAmount };
export type StepDecreasingAmountDistribution = {
  type: 'StepDecreasingAmount';
  stepCount: number;
  decreasePerIntervalNumerator: number;
  decreasePerIntervalDenominator: number;
  startDecreasingOffset?: number;
  maxIntervalCount?: number;
  distributionStartAmount: TokenAmount;
  trailingDistributionIntervalAmount: TokenAmount;
  minValue?: number;
};
export type StepwiseDistribution = {
  type: 'Stepwise';
  steps: Array<{ step: number; amount: TokenAmount }>;
};
export type LinearDistribution = {
  type: 'Linear';
  a: number;
  d: number;
  startStep?: number;
  startingAmount: TokenAmount;
  minValue?: number;
  maxValue?: number;
};
export type PolynomialDistribution = {
  type: 'Polynomial';
  a: number;
  d: number;
  m: number;
  n: number;
  o: number;
  startMoment?: number;
  b: TokenAmount;
  minValue?: number;
  maxValue?: number;
};
export type ExponentialDistribution = {
  type: 'Exponential';
  a: number;
  d: number;
  m: number;
  n: number;
  o: number;
  startMoment?: number;
  b: TokenAmount;
  minValue?: number;
  maxValue?: number;
};
export type LogarithmicDistribution = {
  type: 'Logarithmic';
  a: number;
  d: number;
  m: number;
  n: number;
  o: number;
  startMoment?: number;
  b: TokenAmount;
  minValue?: number;
  maxValue?: number;
};
export type InvertedLogarithmicDistribution = {
  type: 'InvertedLogarithmic';
  a: number;
  d: number;
  m: number;
  n: number;
  o: number;
  startMoment?: number;
  b: TokenAmount;
  minValue?: number;
  maxValue?: number;
};

export type DistributionFunction =
  | FixedAmountDistribution
  | RandomDistribution
  | StepDecreasingAmountDistribution
  | StepwiseDistribution
  | LinearDistribution
  | PolynomialDistribution
  | ExponentialDistribution
  | LogarithmicDistribution
  | InvertedLogarithmicDistribution;

const integerSchema = z.number().int();

const nonNegativeInteger = integerSchema.min(0);
const positiveInteger = integerSchema.min(1);

const optionalNonNegativeInteger = nonNegativeInteger.optional();

const fixedAmountSchema = z.object({
  type: z.literal('FixedAmount'),
  amount: tokenAmountSchema
});

const randomDistributionSchema = z.object({
  type: z.literal('Random'),
  min: tokenAmountSchema,
  max: tokenAmountSchema
});

const stepDecreasingAmountSchema = z.object({
  type: z.literal('StepDecreasingAmount'),
  stepCount: positiveInteger,
  decreasePerIntervalNumerator: nonNegativeInteger,
  decreasePerIntervalDenominator: positiveInteger,
  startDecreasingOffset: optionalNonNegativeInteger,
  maxIntervalCount: positiveInteger.max(65535).default(128),
  distributionStartAmount: tokenAmountSchema,
  trailingDistributionIntervalAmount: tokenAmountSchema,
  minValue: optionalNonNegativeInteger
});

const stepwiseSchema = z.object({
  type: z.literal('Stepwise'),
  steps: z
    .array(
      z.object({
        step: nonNegativeInteger,
        amount: tokenAmountSchema
      })
    )
    .min(1)
});

const linearSchema = z.object({
  type: z.literal('Linear'),
  a: integerSchema,
  d: positiveInteger,
  startStep: optionalNonNegativeInteger,
  startingAmount: tokenAmountSchema,
  minValue: integerSchema.optional(),
  maxValue: integerSchema.optional()
});

const polynomialSchema = z.object({
  type: z.literal('Polynomial'),
  a: integerSchema,
  d: positiveInteger,
  m: integerSchema,
  n: positiveInteger,
  o: integerSchema,
  startMoment: optionalNonNegativeInteger,
  b: tokenAmountSchema,
  minValue: integerSchema.optional(),
  maxValue: integerSchema.optional()
});

const exponentialSchema = z.object({
  type: z.literal('Exponential'),
  a: nonNegativeInteger,
  d: positiveInteger,
  m: integerSchema,
  n: positiveInteger,
  o: integerSchema,
  startMoment: optionalNonNegativeInteger,
  b: tokenAmountSchema,
  minValue: integerSchema.optional(),
  maxValue: integerSchema.optional()
});

const logarithmicSchema = z.object({
  type: z.literal('Logarithmic'),
  a: integerSchema,
  d: positiveInteger,
  m: positiveInteger,
  n: positiveInteger,
  o: integerSchema,
  startMoment: optionalNonNegativeInteger,
  b: tokenAmountSchema,
  minValue: integerSchema.optional(),
  maxValue: integerSchema.optional()
});

const invertedLogarithmicSchema = z.object({
  type: z.literal('InvertedLogarithmic'),
  a: integerSchema,
  d: positiveInteger,
  m: positiveInteger,
  n: positiveInteger,
  o: integerSchema,
  startMoment: optionalNonNegativeInteger,
  b: tokenAmountSchema,
  minValue: integerSchema.optional(),
  maxValue: integerSchema.optional()
});

export const distributionFunctionSchema = z
  .discriminatedUnion('type', [
    fixedAmountSchema,
    randomDistributionSchema,
    stepDecreasingAmountSchema,
    stepwiseSchema,
    linearSchema,
    polynomialSchema,
    exponentialSchema,
    logarithmicSchema,
    invertedLogarithmicSchema
  ])
  .superRefine((value, ctx) => {
    if (value.type === 'Random') {
      const min = BigInt(value.min);
      const max = BigInt(value.max);
      if (min > max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Random distribution min must be less than or equal to max'
        });
      }
    }
    if (value.type === 'Stepwise') {
      const steps = [...value.steps].sort((a, b) => a.step - b.step);
      const hasDuplicates = steps.some((entry, index) => index > 0 && entry.step === steps[index - 1].step);
      if (hasDuplicates) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Stepwise distribution steps must have unique step numbers.'
        });
      }
    }
    if (value.type === 'StepDecreasingAmount' && value.maxIntervalCount !== undefined) {
      if (!Number.isFinite(value.maxIntervalCount) || value.maxIntervalCount <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Step decreasing amount max interval count must be positive.'
        });
      }
    }
  });
