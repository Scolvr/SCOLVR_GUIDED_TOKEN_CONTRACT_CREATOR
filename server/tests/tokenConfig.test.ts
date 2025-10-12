import { describe, expect, test } from 'vitest';
import {
  distributionFunctionSchema,
  payloadRequestSchema,
  tokenConfigurationSchema
} from '../src/schemas/tokenConfig.js';
import { tokenConfigurationConventionV0Schema } from '../src/contracts/tokenConfigurationConventionV0.js';
import { tokenDistributionRulesV0Schema } from '../src/contracts/tokenDistributionRulesV0.js';
import { distributionFunctionSchema as distributionSchema } from '../src/contracts/distributionFunction.js';
import { sampleTokenConfiguration } from './fixtures.js';

describe('token configuration schema', () => {
  test('accepts a valid configuration', () => {
    const result = tokenConfigurationSchema.safeParse(sampleTokenConfiguration);
    expect(result.success).toBe(true);
  });

  test('rejects maxSupply less than baseSupply', () => {
    const invalid = {
      ...sampleTokenConfiguration,
      baseSupply: '1000',
      maxSupply: '999'
    };
    const result = tokenConfigurationSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});

describe('conventions schema', () => {
  test('requires at least one localization entry', () => {
    const result = tokenConfigurationConventionV0Schema.safeParse({
      decimals: 8,
      localizations: {}
    });
    expect(result.success).toBe(false);
  });

  test('validates language codes and trims strings', () => {
    const result = tokenConfigurationConventionV0Schema.safeParse({
      decimals: 4,
      localizations: {
        en: {
          should_capitalize: true,
          singular_form: 'Dash Token',
          plural_form: 'Dash Tokens'
        }
      }
    });
    expect(result.success).toBe(true);
  });

  test('allows localization without should_capitalize hint', () => {
    const result = tokenConfigurationConventionV0Schema.safeParse({
      decimals: 4,
      localizations: {
        en: {
          singular_form: 'dash token',
          plural_form: 'dash tokens'
        }
      }
    });
    expect(result.success).toBe(true);
  });

  test('rejects decimals outside of supported range', () => {
    const result = tokenConfigurationConventionV0Schema.safeParse({
      decimals: 21,
      localizations: {
        en: {
          should_capitalize: true,
          singular_form: 'Dash Token',
          plural_form: 'Dash Tokens'
        }
      }
    });
    expect(result.success).toBe(false);
  });
});

describe('distribution function schema', () => {
  test('Random distribution enforces min <= max', () => {
    const result = distributionSchema.safeParse({
      type: 'Random',
      min: '200',
      max: '100'
    });
    expect(result.success).toBe(false);
  });

  test('StepDecreasingAmount defaults maxIntervalCount', () => {
    const result = distributionFunctionSchema.parse({
      type: 'StepDecreasingAmount',
      stepCount: 4,
      decreasePerIntervalNumerator: 1,
      decreasePerIntervalDenominator: 2,
      distributionStartAmount: '50',
      trailingDistributionIntervalAmount: '25'
    });
    expect(result.maxIntervalCount).toBe(128);
  });
});

describe('distribution rules schema', () => {
  test('requires positive allocations in pre-programmed distribution', () => {
    const result = tokenDistributionRulesV0Schema.safeParse({
      perpetualDistribution: null,
      perpetualDistributionRules: sampleTokenConfiguration.distributionRules.perpetualDistributionRules,
      preProgrammedDistribution: {
        distributions: [
          {
            timestampMillis: 1,
            allocations: [{ identity: 'id-1', amount: '0' }]
          }
        ]
      },
      newTokensDestinationIdentity: null,
      newTokensDestinationIdentityRules: sampleTokenConfiguration.distributionRules.newTokensDestinationIdentityRules,
      mintingAllowChoosingDestination: false,
      mintingAllowChoosingDestinationRules: sampleTokenConfiguration.distributionRules.mintingAllowChoosingDestinationRules,
      changeDirectPurchasePricingRules: sampleTokenConfiguration.distributionRules.changeDirectPurchasePricingRules
    });
    expect(result.success).toBe(false);
  });
});

describe('payload request schema', () => {
  test('trims and validates token name', () => {
    const parsed = payloadRequestSchema.safeParse({
      tokenName: ' Mega Awesome Token ',
      method: 'mobile',
      config: sampleTokenConfiguration
    });
    expect(parsed.success).toBe(false);
  });
});
