#[derive(
    Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq, PartialOrd, Default,
)]
#[serde(rename_all = "camelCase")]
pub struct TokenConfigurationConventionV0 {
    #[serde(default)]
    pub localizations: BTreeMap<String, TokenConfigurationLocalization>,
    #[serde(default = "default_decimals")]
    pub decimals: u8,
}
