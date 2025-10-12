import { z } from 'zod';
import {
  AuthorizedActionTakers,
  authorizedActionTakersSchema,
  defaultAuthorizedActionTakers
} from './authorizedActionTakers.js';

export interface ChangeControlRulesV0 {
  authorizedToMakeChange: AuthorizedActionTakers;
  adminActionTakers: AuthorizedActionTakers;
  changingAuthorizedActionTakersToNoOneAllowed: boolean;
  changingAdminActionTakersToNoOneAllowed: boolean;
  selfChangingAdminActionTakersAllowed: boolean;
}

export const changeControlRulesV0Schema = z
  .object({
    authorizedToMakeChange: authorizedActionTakersSchema.default(defaultAuthorizedActionTakers()),
    adminActionTakers: authorizedActionTakersSchema.default(defaultAuthorizedActionTakers()),
    changingAuthorizedActionTakersToNoOneAllowed: z.boolean().default(false),
    changingAdminActionTakersToNoOneAllowed: z.boolean().default(false),
    selfChangingAdminActionTakersAllowed: z.boolean().default(false)
  })
  .transform((value) => ({
    authorizedToMakeChange: value.authorizedToMakeChange,
    adminActionTakers: value.adminActionTakers,
    changingAuthorizedActionTakersToNoOneAllowed: value.changingAuthorizedActionTakersToNoOneAllowed,
    changingAdminActionTakersToNoOneAllowed: value.changingAdminActionTakersToNoOneAllowed,
    selfChangingAdminActionTakersAllowed: value.selfChangingAdminActionTakersAllowed
  } satisfies ChangeControlRulesV0));

export function defaultChangeControlRules(): ChangeControlRulesV0 {
  return {
    authorizedToMakeChange: defaultAuthorizedActionTakers(),
    adminActionTakers: defaultAuthorizedActionTakers(),
    changingAuthorizedActionTakersToNoOneAllowed: false,
    changingAdminActionTakersToNoOneAllowed: false,
    selfChangingAdminActionTakersAllowed: false
  };
}

export function defaultContractOwnerChangeControlRules(): ChangeControlRulesV0 {
  return {
    authorizedToMakeChange: { kind: 'ContractOwner' },
    adminActionTakers: { kind: 'ContractOwner' },
    changingAuthorizedActionTakersToNoOneAllowed: false,
    changingAdminActionTakersToNoOneAllowed: false,
    selfChangingAdminActionTakersAllowed: false
  };
}
