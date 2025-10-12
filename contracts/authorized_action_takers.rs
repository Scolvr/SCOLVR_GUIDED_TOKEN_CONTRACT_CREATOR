#[derive(
    Serialize, Deserialize, Decode, Encode, Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Default,
)]
pub enum AuthorizedActionTakers {
    #[default] NoOne,
    ContractOwner,
    Identity(Identifier),
    MainGroup,
    Group(GroupContractPosition),
}
