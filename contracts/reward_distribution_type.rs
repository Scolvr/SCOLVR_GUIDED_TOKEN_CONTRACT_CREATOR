#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq, PartialOrd)]
#[serde(rename_all = "camelCase")]
pub enum RewardDistributionType {
    BlockBasedDistribution {
        interval: BlockHeightInterval,
        function: DistributionFunction,
    },
    TimeBasedDistribution {
        interval: TimestampMillisInterval,
        function: DistributionFunction,
    },
    EpochBasedDistribution {
        interval: EpochInterval,
        function: DistributionFunction,
    },
}
