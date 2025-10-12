#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq, PartialOrd)]
#[serde(rename_all = "camelCase")]
pub struct TokenPerpetualDistributionV0 {
    pub distribution_type: RewardDistributionType,
    pub distribution_recipient: TokenDistributionRecipient,
}
