import { z } from 'zod';
import { tokenConfigurationSchema, registrationMethodSchema } from './schemas/tokenConfig.js';
import { tokenConfigurationConventionV0Schema } from './contracts/tokenConfigurationConventionV0.js';
import { tokenKeepsHistoryRulesV0Schema } from './contracts/tokenKeepsHistoryRulesV0.js';
import { changeControlRulesV0Schema } from './contracts/changeControlRulesV0.js';
import { tokenDistributionRulesV0Schema } from './contracts/tokenDistributionRulesV0.js';
import { authorizedActionTakersSchema } from './contracts/authorizedActionTakers.js';
import { groupContractPositionSchema, tokenAmountSchema } from './contracts/shared.js';
import { tokenMarketplaceRulesV0Schema } from './contracts/tokenMarketplaceRulesV0.js';

const stepIdSchema = z.enum(['naming', 'permissions', 'distribution', 'advanced', 'registration']);

export type StepId = z.infer<typeof stepIdSchema>;

export type StepValidationRequest = {
  stepId: StepId;
  payload: unknown;
};

export type StepValidationResponse = {
  stepId: StepId;
  validity: 'valid' | 'invalid';
  reasons?: string[];
};

export const stepValidationRequestSchema = z.object({
  stepId: stepIdSchema,
  payload: z.unknown()
});

const languageCodePattern = /^[a-z]{2}$/;
const localizationSchema = z.object({
  should_capitalize: z.boolean().optional(),
  singular_form: z.string(),
  plural_form: z.string()
});

const namingPayloadSchema = z
  .object({
    tokenName: z.string(),
    decimals: z.number().int().min(0).max(18).optional(),
    conventions: z
      .object({
        decimals: z.number().int().min(0).max(18),
        localizations: z.record(localizationSchema)
      })
      .optional(),
    localizations: z.record(localizationSchema).optional()
  })
  .passthrough();

const permissionsPayloadSchema = z
  .object({
    decimals: z.number().int().min(0).max(18),
    baseSupply: tokenAmountSchema,
    maxSupply: tokenAmountSchema.nullish(),
    keepsHistory: tokenKeepsHistoryRulesV0Schema,
    startAsPaused: z.boolean(),
    allowTransferToFrozenBalance: z.boolean(),
    maxSupplyChangeRules: changeControlRulesV0Schema
  })
  .passthrough();

const distributionPayloadSchema = z
  .object({
    distributionRules: tokenDistributionRulesV0Schema
  })
  .passthrough();

const advancedPayloadSchema = z
  .object({
    manualMintingRules: changeControlRulesV0Schema,
    manualBurningRules: changeControlRulesV0Schema,
    freezeRules: changeControlRulesV0Schema,
    unfreezeRules: changeControlRulesV0Schema,
    destroyFrozenFundsRules: changeControlRulesV0Schema,
    emergencyActionRules: changeControlRulesV0Schema,
    conventionsChangeRules: changeControlRulesV0Schema,
    marketplaceRules: tokenMarketplaceRulesV0Schema,
    mainControlGroup: groupContractPositionSchema.nullish(),
    mainControlGroupCanBeModified: authorizedActionTakersSchema,
    description: z.string().trim().max(2048).optional().nullable()
  })
  .passthrough();

const registrationWalletSchema = z
  .object({
    mnemonic: z.string().trim().min(1).optional(),
    privateKey: z.string().trim().min(1).optional()
  })
  .default({});

const registrationIdentitySchema = z
  .object({
    id: z.string().trim().default('')
  })
  .default({ id: '' });

const registrationPreflightSchema = z
  .object({
    mobile: z.object({ qrGenerated: z.boolean().optional() }).optional(),
    det: z.object({ jsonDisplayed: z.boolean().optional() }).optional(),
    self: z.object({ warningAcknowledged: z.boolean().optional() }).optional()
  })
  .default({});

const registrationPayloadSchema = z.object({
  wallet: registrationWalletSchema,
  identity: registrationIdentitySchema,
  method: registrationMethodSchema.optional(),
  preflight: registrationPreflightSchema
});

function valid(stepId: StepId): StepValidationResponse {
  return { stepId, validity: 'valid' };
}

function invalid(stepId: StepId, reasons: string[]): StepValidationResponse {
  if (reasons.length === 0) {
    return { stepId, validity: 'invalid' };
  }
  return { stepId, validity: 'invalid', reasons: Array.from(new Set(reasons)) };
}

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.');
    const prefix = path.length > 0 ? `${path}: ` : '';
    return `${prefix}${issue.message}`;
  });
}

function collectLocalizationIssues(source: Record<string, unknown> | undefined): string[] {
  if (!source || Object.keys(source).length === 0) {
    return ['Add at least one localization.'];
  }

  const reasons: string[] = [];
  let hasValidEntry = false;

  Object.entries(source).forEach(([code, raw], index) => {
    const position = index + 1;
    if (!languageCodePattern.test(code)) {
      reasons.push(`Localization ${position} language code: Enter a 2-letter lowercase ISO 639-1 code.`);
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      reasons.push(`Localization ${position} singular form: Enter a singular name.`);
      reasons.push(`Localization ${position} plural form: Enter a plural name.`);
      return;
    }
    const value = raw as Record<string, unknown>;
    const shouldCapitalize = value.should_capitalize;
    if (typeof shouldCapitalize !== 'undefined' && typeof shouldCapitalize !== 'boolean') {
      reasons.push(`Localization ${position} should capitalize: Localization should_capitalize must be a boolean when provided.`);
    }
    const singularRaw = typeof value.singular_form === 'string' ? value.singular_form : '';
    const singularTrimmed = singularRaw.trim();
    if (singularTrimmed.length === 0) {
      reasons.push(`Localization ${position} singular form: Enter a singular name.`);
    } else if (singularTrimmed !== singularRaw) {
      reasons.push(`Localization ${position} singular form: Remove leading or trailing spaces.`);
    }
    const pluralRaw = typeof value.plural_form === 'string' ? value.plural_form : '';
    const pluralTrimmed = pluralRaw.trim();
    if (pluralTrimmed.length === 0) {
      reasons.push(`Localization ${position} plural form: Enter a plural name.`);
    } else if (pluralTrimmed !== pluralRaw) {
      reasons.push(`Localization ${position} plural form: Remove leading or trailing spaces.`);
    }
    if (
      languageCodePattern.test(code) &&
      singularTrimmed.length > 0 &&
      singularTrimmed === singularRaw &&
      pluralTrimmed.length > 0 &&
      pluralTrimmed === pluralRaw
    ) {
      hasValidEntry = true;
    }
  });

  if (!hasValidEntry) {
    reasons.push('Add at least one localization.');
  }

  return Array.from(new Set(reasons));
}

function validateNaming(payload: unknown): StepValidationResponse {
  const parsed = namingPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return invalid('naming', ['Provide token naming details.']);
  }

  const reasons: string[] = [];
  const rawName = parsed.data.tokenName;
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    reasons.push('Enter a token name.');
  }
  if (trimmed.length < 2) {
    reasons.push('Token name must be at least 2 characters.');
  }
  if (trimmed.length > 64) {
    reasons.push('Token name must be 64 characters or fewer.');
  }
  if (trimmed !== rawName) {
    reasons.push('Remove leading or trailing spaces.');
  }

  const localizationSource = parsed.data.conventions?.localizations ?? parsed.data.localizations;
  reasons.push(...collectLocalizationIssues(localizationSource as Record<string, unknown> | undefined));

  const conventionsResult = tokenConfigurationConventionV0Schema.safeParse(
    parsed.data.conventions ?? {
      decimals: parsed.data.decimals ?? 8,
      localizations: localizationSource
    }
  );
  if (!conventionsResult.success) {
    reasons.push(...formatIssues(conventionsResult.error));
  }

  if (reasons.length > 0) {
    return invalid('naming', reasons);
  }

  return valid('naming');
}

function validatePermissions(payload: unknown): StepValidationResponse {
  const parsed = permissionsPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return invalid('permissions', formatIssues(parsed.error));
  }

  const reasons: string[] = [];
  const base = BigInt(parsed.data.baseSupply);
  if (parsed.data.maxSupply !== null && parsed.data.maxSupply !== undefined) {
    const max = BigInt(parsed.data.maxSupply);
    if (max < base) {
      reasons.push('Max supply must be greater than or equal to base supply.');
    }
  }

  if (reasons.length > 0) {
    return invalid('permissions', reasons);
  }

  return valid('permissions');
}

function validateDistribution(payload: unknown): StepValidationResponse {
  const parsed = distributionPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return invalid('distribution', formatIssues(parsed.error));
  }

  const reasons: string[] = [];
  const { distributionRules } = parsed.data;

  if (distributionRules.perpetualDistribution) {
    const { distributionType, distributionRecipient } = distributionRules.perpetualDistribution;
    if (
      distributionType.type === 'EpochBasedDistribution' &&
      distributionRecipient.kind !== 'EvonodesByParticipation'
    ) {
      reasons.push('Epoch-based distributions must target Evonodes by participation.');
    }
  }

  if (distributionRules.preProgrammedDistribution) {
    const hasValidEntry = distributionRules.preProgrammedDistribution.distributions.some((entry) =>
      entry.allocations.some((allocation) => BigInt(allocation.amount) > 0n)
    );
    if (!hasValidEntry) {
      reasons.push('Add at least one pre-programmed distribution allocation greater than zero.');
    }
  }

  if (
    !distributionRules.perpetualDistribution &&
    !distributionRules.preProgrammedDistribution &&
    !distributionRules.mintingAllowChoosingDestination
  ) {
    reasons.push('Configure a perpetual or pre-programmed distribution, or enable destination selection.');
  }

  if (reasons.length > 0) {
    return invalid('distribution', reasons);
  }

  return valid('distribution');
}

function validateAdvanced(payload: unknown): StepValidationResponse {
  const parsed = advancedPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return invalid('advanced', formatIssues(parsed.error));
  }

  const reasons: string[] = [];
  const description = parsed.data.description;
  if (typeof description === 'string' && description.trim().length === 0) {
    reasons.push('Description must not be empty.');
  }

  return reasons.length > 0 ? invalid('advanced', reasons) : valid('advanced');
}

function validateRegistration(payload: unknown): StepValidationResponse {
  const parsed = registrationPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    const reasons = formatIssues(parsed.error);
    return invalid('registration', reasons.length > 0 ? reasons : ['Provide registration details.']);
  }

  const { method, preflight } = parsed.data;
  if (!method) {
    return invalid('registration', ['Select a valid registration method.']);
  }

  switch (method) {
    case 'mobile': {
      if (!preflight.mobile?.qrGenerated) {
        return invalid('registration', ['Generate the QR codes before continuing.']);
      }
      break;
    }
    case 'det': {
      if (!preflight.det?.jsonDisplayed) {
        return invalid('registration', ['Review the export JSON before continuing.']);
      }
      break;
    }
    case 'self': {
      if (!preflight.self?.warningAcknowledged) {
        return invalid('registration', ['Acknowledge the self-registration warning before continuing.']);
      }
      break;
    }
    default:
      return invalid('registration', ['Select a valid registration method.']);
  }

  return valid('registration');
}

export function validateStep(request: StepValidationRequest): StepValidationResponse {
  const parsed = stepValidationRequestSchema.safeParse(request);
  if (!parsed.success) {
    return invalid('naming', ['Invalid validation request.']);
  }

  switch (parsed.data.stepId) {
    case 'naming':
      return validateNaming(parsed.data.payload);
    case 'permissions':
      return validatePermissions(parsed.data.payload);
    case 'distribution':
      return validateDistribution(parsed.data.payload);
    case 'advanced':
      return validateAdvanced(parsed.data.payload);
    case 'registration':
      return validateRegistration(parsed.data.payload);
    default:
      return invalid(parsed.data.stepId, ['Unsupported step identifier.']);
  }
}

export function validateFullConfiguration(configuration: unknown) {
  return tokenConfigurationSchema.safeParse(configuration);
}
