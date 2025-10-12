#[platform_serialize(unversioned)]
pub enum TokenDistributionRecipient {
    #[default]
    ContractOwner,
    Identity(Identifier),
    EvonodesByParticipation,
}
