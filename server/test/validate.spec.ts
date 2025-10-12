import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { validateStep } from '../src/validator.js';
import { sampleTokenConfiguration } from '../tests/fixtures.js';

const baseNamingPayload = {
  tokenName: 'Example Token',
  conventions: {
    decimals: 8,
    localizations: {
      en: {
        should_capitalize: true,
        singular_form: 'Example Token',
        plural_form: 'Example Tokens'
      }
    }
  }
};

describe('validateStep function', () => {
  it('accepts a well-formed naming payload', () => {
    const result = validateStep({ stepId: 'naming', payload: baseNamingPayload });
    expect(result).toStrictEqual({ stepId: 'naming', validity: 'valid' });
  });

  it('accepts naming payload without should_capitalize hint', () => {
    const result = validateStep({
      stepId: 'naming',
      payload: {
        tokenName: 'Example Token',
        conventions: {
          decimals: 8,
          localizations: {
            en: {
              singular_form: 'example token',
              plural_form: 'example tokens'
            }
          }
        }
      }
    });
    expect(result.validity).toBe('valid');
  });

  it('rejects naming payload with no localizations provided', () => {
    const result = validateStep({
      stepId: 'naming',
      payload: { ...baseNamingPayload, conventions: { decimals: 8, localizations: {} } }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain('Add at least one localization.');
  });

  it('rejects naming payload with leading or trailing spaces', () => {
    const result = validateStep({
      stepId: 'naming',
      payload: { ...baseNamingPayload, tokenName: ' Example Token ' }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain('Remove leading or trailing spaces.');
  });

  it('enforces localization field presence', () => {
    const result = validateStep({
      stepId: 'naming',
      payload: {
        tokenName: 'Example Token',
        conventions: {
          decimals: 8,
          localizations: {
            en: {
              should_capitalize: true,
              singular_form: 'Example Token',
              plural_form: ''
            }
          }
        }
      }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain('Localization 1 plural form: Enter a plural name.');
  });

  it('enforces max supply bound during permissions validation', () => {
    const result = validateStep({
      stepId: 'permissions',
      payload: {
        decimals: 8,
        baseSupply: '200',
        maxSupply: '100',
        keepsHistory: sampleTokenConfiguration.keepsHistory,
        startAsPaused: false,
        allowTransferToFrozenBalance: false,
        maxSupplyChangeRules: sampleTokenConfiguration.maxSupplyChangeRules
      }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain('Max supply must be greater than or equal to base supply.');
  });

  it('accepts permissions payload with valid values', () => {
    const result = validateStep({
      stepId: 'permissions',
      payload: {
        decimals: 8,
        baseSupply: '100',
        maxSupply: '250',
        keepsHistory: sampleTokenConfiguration.keepsHistory,
        startAsPaused: false,
        allowTransferToFrozenBalance: true,
        maxSupplyChangeRules: sampleTokenConfiguration.maxSupplyChangeRules
      }
    });
    expect(result.validity).toBe('valid');
  });

  it('rejects distribution payload without any strategy', () => {
    const result = validateStep({
      stepId: 'distribution',
      payload: {
        distributionRules: {
          perpetualDistribution: null,
          perpetualDistributionRules: sampleTokenConfiguration.distributionRules.perpetualDistributionRules,
          preProgrammedDistribution: null,
          newTokensDestinationIdentity: null,
          newTokensDestinationIdentityRules: sampleTokenConfiguration.distributionRules.newTokensDestinationIdentityRules,
          mintingAllowChoosingDestination: false,
          mintingAllowChoosingDestinationRules: sampleTokenConfiguration.distributionRules.mintingAllowChoosingDestinationRules,
          changeDirectPurchasePricingRules: sampleTokenConfiguration.distributionRules.changeDirectPurchasePricingRules
        }
      }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain(
      'Configure a perpetual or pre-programmed distribution, or enable destination selection.'
    );
  });

  it('accepts valid distribution rules', () => {
    const result = validateStep({
      stepId: 'distribution',
      payload: {
        distributionRules: sampleTokenConfiguration.distributionRules
      }
    });
    expect(result.validity).toBe('valid');
  });

  it('accepts advanced configuration payloads', () => {
    const result = validateStep({
      stepId: 'advanced',
      payload: {
        manualMintingRules: sampleTokenConfiguration.manualMintingRules,
        manualBurningRules: sampleTokenConfiguration.manualBurningRules,
        freezeRules: sampleTokenConfiguration.freezeRules,
        unfreezeRules: sampleTokenConfiguration.unfreezeRules,
        destroyFrozenFundsRules: sampleTokenConfiguration.destroyFrozenFundsRules,
        emergencyActionRules: sampleTokenConfiguration.emergencyActionRules,
        conventionsChangeRules: sampleTokenConfiguration.conventionsChangeRules,
        marketplaceRules: sampleTokenConfiguration.marketplaceRules,
        mainControlGroup: sampleTokenConfiguration.mainControlGroup,
        mainControlGroupCanBeModified: sampleTokenConfiguration.mainControlGroupCanBeModified,
        description: sampleTokenConfiguration.description
      }
    });
    expect(result.validity).toBe('valid');
  });

  it('requires a registration method to be selected', () => {
    const result = validateStep({
      stepId: 'registration',
      payload: {
        wallet: {},
        identity: { id: '' },
        preflight: {}
      }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain('Select a valid registration method.');
  });

  it('rejects mobile registration until QR codes are generated', () => {
    const result = validateStep({
      stepId: 'registration',
      payload: {
        wallet: {},
        identity: { id: '' },
        method: 'mobile',
        preflight: { mobile: { qrGenerated: false } }
      }
    });
    expect(result.validity).toBe('invalid');
    expect(result.reasons).toContain('Generate the QR codes before continuing.');
  });
});

describe('validate API', () => {
  it('returns 400 for malformed requests', async () => {
    const response = await request(app).post('/api/validate').send({});
    expect(response.status).toBe(400);
    expect(response.body.validity).toBe('invalid');
  });
});
