#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TokenKeepsHistoryRulesV0 {
    #[serde(default = "default_true")]
    pub keeps_transfer_history: bool,
    #[serde(default = "default_true")]
    pub keeps_freezing_history: bool,
    #[serde(default = "default_true")]
    pub keeps_minting_history: bool,
    #[serde(default = "default_true")]
    pub keeps_burning_history: bool,
    #[serde(default = "default_true")]
    pub keeps_direct_pricing_history: bool,
    #[serde(default = "default_true")]
    pub keeps_direct_purchase_history: bool,
}
