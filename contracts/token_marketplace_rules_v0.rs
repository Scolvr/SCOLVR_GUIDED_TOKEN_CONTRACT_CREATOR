pub enum TokenTradeMode {
    #[default] NotTradeable,
}

#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TokenMarketplaceRulesV0 {
    pub trade_mode: TokenTradeMode,
    #[serde(default = "default_change_control_rules")]
    pub trade_mode_change_rules: ChangeControlRules,
}
