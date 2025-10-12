import { z } from 'zod';
import {
  BlockHeightInterval,
  blockHeightIntervalSchema,
  EpochInterval,
  epochIntervalSchema,
  TimestampMillisInterval,
  timestampMillisIntervalSchema
} from './shared.js';
import { DistributionFunction, distributionFunctionSchema } from './distributionFunction.js';

export type RewardDistributionType =
  | {
      type: 'BlockBasedDistribution';
      interval: BlockHeightInterval;
      function: DistributionFunction;
    }
  | {
      type: 'TimeBasedDistribution';
      interval: TimestampMillisInterval;
      function: DistributionFunction;
    }
  | {
      type: 'EpochBasedDistribution';
      interval: EpochInterval;
      function: DistributionFunction;
    };

const blockBasedSchema = z.object({
  type: z.literal('BlockBasedDistribution'),
  interval: blockHeightIntervalSchema,
  function: distributionFunctionSchema
});

const timeBasedSchema = z.object({
  type: z.literal('TimeBasedDistribution'),
  interval: timestampMillisIntervalSchema,
  function: distributionFunctionSchema
});

const epochBasedSchema = z.object({
  type: z.literal('EpochBasedDistribution'),
  interval: epochIntervalSchema,
  function: distributionFunctionSchema
});

export const rewardDistributionTypeSchema = z.discriminatedUnion('type', [
  blockBasedSchema,
  timeBasedSchema,
  epochBasedSchema
]);
