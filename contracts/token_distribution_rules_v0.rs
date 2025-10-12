#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TokenDistributionRulesV0 {
    #[serde(default)]
    pub perpetual_distribution: Option<TokenPerpetualDistribution>,
    #[serde(default = "default_change_control_rules")]
    pub perpetual_distribution_rules: ChangeControlRules,
    #[serde(default)]
    pub pre_programmed_distribution: Option<TokenPreProgrammedDistribution>,
    #[serde(default)]
    pub new_tokens_destination_identity: Option<Identifier>,
    #[serde(default = "default_change_control_rules")]
    pub new_tokens_destination_identity_rules: ChangeControlRules,
    #[serde(default = "default_minting_allow_choosing_destination")]
    pub minting_allow_choosing_destination: bool,
    #[serde(default = "default_change_control_rules")]
    pub minting_allow_choosing_destination_rules: ChangeControlRules,
    #[serde(default = "default_change_control_rules")]
    pub change_direct_purchase_pricing_rules: ChangeControlRules,
}
