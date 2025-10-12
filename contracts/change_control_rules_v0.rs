#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq, Default)]
pub struct ChangeControlRulesV0 {
    pub authorized_to_make_change: AuthorizedActionTakers,
    pub admin_action_takers: AuthorizedActionTakers,
    pub changing_authorized_action_takers_to_no_one_allowed: bool,
    pub changing_admin_action_takers_to_no_one_allowed: bool,
    pub self_changing_admin_action_takers_allowed: bool,
}
