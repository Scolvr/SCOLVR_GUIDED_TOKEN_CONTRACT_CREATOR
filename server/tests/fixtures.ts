import { TokenConfigurationV0 } from '../src/schemas/tokenConfig.js';
import {
  defaultChangeControlRules,
  defaultContractOwnerChangeControlRules
} from '../src/contracts/changeControlRulesV0.js';
import { defaultTokenKeepsHistoryRules } from '../src/contracts/tokenKeepsHistoryRulesV0.js';

export const sampleTokenConfiguration: TokenConfigurationV0 = {
  conventions: {
    decimals: 8,
    localizations: {
      en: {
        should_capitalize: true,
        singular_form: 'Mega Awesome Token',
        plural_form: 'Mega Awesome Tokens'
      }
    }
  },
  conventionsChangeRules: defaultChangeControlRules(),
  baseSupply: '1000',
  maxSupply: '100000',
  keepsHistory: defaultTokenKeepsHistoryRules(),
  startAsPaused: false,
  allowTransferToFrozenBalance: false,
  maxSupplyChangeRules: defaultChangeControlRules(),
  distributionRules: {
    perpetualDistribution: {
      distributionType: {
        type: 'BlockBasedDistribution',
        interval: { intervalBlocks: 30 },
        function: {
          type: 'FixedAmount',
          amount: '10'
        }
      },
      distributionRecipient: { kind: 'ContractOwner' }
    },
    perpetualDistributionRules: defaultChangeControlRules(),
    preProgrammedDistribution: {
      distributions: [
        {
          timestampMillis: 0,
          allocations: [
            { identity: 'contract-1', amount: '100' },
            { identity: 'contract-2', amount: '50' }
          ]
        }
      ]
    },
    newTokensDestinationIdentity: 'destination-identity',
    newTokensDestinationIdentityRules: defaultChangeControlRules(),
    mintingAllowChoosingDestination: false,
    mintingAllowChoosingDestinationRules: defaultChangeControlRules(),
    changeDirectPurchasePricingRules: defaultChangeControlRules()
  },
  marketplaceRules: {
    tradeMode: 'NotTradeable',
    tradeModeChangeRules: defaultChangeControlRules()
  },
  manualMintingRules: defaultContractOwnerChangeControlRules(),
  manualBurningRules: defaultContractOwnerChangeControlRules(),
  freezeRules: defaultChangeControlRules(),
  unfreezeRules: defaultChangeControlRules(),
  destroyFrozenFundsRules: defaultChangeControlRules(),
  emergencyActionRules: defaultChangeControlRules(),
  mainControlGroup: {
    contractId: 'group-1',
    position: 0
  },
  mainControlGroupCanBeModified: { kind: 'ContractOwner' },
  description: 'Sample token configuration.'
};
