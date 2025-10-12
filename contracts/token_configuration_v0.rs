#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TokenConfigurationV0 {
    pub conventions: TokenConfigurationConvention,
    #[serde(default = "default_change_control_rules")]
    pub conventions_change_rules: ChangeControlRules,
    #[serde(default)]
    pub base_supply: TokenAmount,
    #[serde(default)]
    pub max_supply: Option<TokenAmount>,
    #[serde(default = "default_token_keeps_history_rules")]
    pub keeps_history: TokenKeepsHistoryRules,
    #[serde(default = "default_starts_as_paused")]
    pub start_as_paused: bool,
    #[serde(default = "default_allow_transfer_to_frozen_balance")]
    pub allow_transfer_to_frozen_balance: bool,
    #[serde(default = "default_change_control_rules")]
    pub max_supply_change_rules: ChangeControlRules,
    #[serde(default = "default_token_distribution_rules")]
    pub distribution_rules: TokenDistributionRules,
    #[serde(default = "default_token_marketplace_rules")]
    pub marketplace_rules: TokenMarketplaceRules,
    #[serde(default = "default_contract_owner_change_control_rules")]
    pub manual_minting_rules: ChangeControlRules,
    #[serde(default = "default_contract_owner_change_control_rules")]
    pub manual_burning_rules: ChangeControlRules,
    #[serde(default = "default_change_control_rules")]
    pub freeze_rules: ChangeControlRules,
    #[serde(default = "default_change_control_rules")]
    pub unfreeze_rules: ChangeControlRules,
    #[serde(default = "default_change_control_rules")]
    pub destroy_frozen_funds_rules: ChangeControlRules,
    #[serde(default = "default_change_control_rules")]
    pub emergency_action_rules: ChangeControlRules,
    #[serde(default)]
    pub main_control_group: Option<GroupContractPosition>,
    #[serde(default)]
    pub main_control_group_can_be_modified: AuthorizedActionTakers,
    #[serde(default)]
    pub description: Option<String>,
}
