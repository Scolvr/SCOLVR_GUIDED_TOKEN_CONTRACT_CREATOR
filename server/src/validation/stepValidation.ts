import { z } from 'zod';
import {
  changeControlRulesSchema,
  distributionRulesSchema,
  registrationMethodSchema,
  tokenConfigurationSchema
} from '../schemas/tokenConfig.js';

export type StepId = 'naming' | 'permissions' | 'distribution' | 'advanced' | 'registration';

export interface StepValidationResult {
  stepId: StepId;
  validity: 'valid' | 'invalid';
  reasons: string[];
}

const stepIdSchema = z.enum(['naming', 'permissions', 'distribution', 'advanced', 'registration']);

const namingPayloadSchema = z.object({
  tokenName: z.string()
});

const permissionsPayloadSchema = z.object({
  changeRules: changeControlRulesSchema
});

const distributionPayloadSchema = z.object({
  distributionRules: distributionRulesSchema
});

const advancedPayloadSchema = z.object({
  configuration: tokenConfigurationSchema
});

const registrationPayloadSchema = z.object({
  method: registrationMethodSchema
});

export const stepValidationRequestSchema = z.object({
  stepId: stepIdSchema,
  payload: z.unknown()
});

export type StepValidationRequest = z.infer<typeof stepValidationRequestSchema>;

export function validateStep(stepId: StepId, payload: unknown): StepValidationResult {
  switch (stepId) {
    case 'naming':
      return validateNaming(payload);
    case 'permissions':
      return validateViaSchema('permissions', permissionsPayloadSchema, payload);
    case 'distribution':
      return validateViaSchema('distribution', distributionPayloadSchema, payload);
    case 'advanced':
      return validateViaSchema('advanced', advancedPayloadSchema, payload);
    case 'registration':
      return validateViaSchema('registration', registrationPayloadSchema, payload);
    default:
      return {
        stepId,
        validity: 'invalid',
        reasons: ['Unsupported step identifier.']
      };
  }
}

function validateNaming(payload: unknown): StepValidationResult {
  const parsed = namingPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      stepId: 'naming',
      validity: 'invalid',
      reasons: formatZodIssues(parsed.error)
    };
  }

  const rawValue = parsed.data.tokenName;
  const trimmed = rawValue.trim();
  const reasons: string[] = [];

  if (trimmed !== rawValue) {
    reasons.push('Token name must not include leading or trailing whitespace.');
  }
  if (trimmed.length < 2 || trimmed.length > 64) {
    reasons.push('Token name must be between 2 and 64 characters.');
  }

  if (reasons.length > 0) {
    return {
      stepId: 'naming',
      validity: 'invalid',
      reasons
    };
  }

  return {
    stepId: 'naming',
    validity: 'valid',
    reasons: []
  };
}

function validateViaSchema(stepId: StepId, schema: z.ZodTypeAny, payload: unknown): StepValidationResult {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return {
      stepId,
      validity: 'invalid',
      reasons: formatZodIssues(parsed.error)
    };
  }

  return {
    stepId,
    validity: 'valid',
    reasons: []
  };
}

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.');
    const prefix = path ? `${path}: ` : '';
    return `${prefix}${issue.message}`;
  });
}
