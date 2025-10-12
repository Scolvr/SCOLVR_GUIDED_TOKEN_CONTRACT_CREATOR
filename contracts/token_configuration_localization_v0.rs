#[derive(Serialize, Deserialize, Decode, Encode, Debug, Clone, PartialEq, Eq, PartialOrd)]
#[serde(rename_all = "camelCase")]
pub struct TokenConfigurationLocalizationV0 {
/// Indicates whether the token name should be capitalized when displayed.
///
/// This is a stylistic hint for clients (e.g., "Dash" vs. "dash") and is typically
/// applied to both singular and plural forms unless overridden.
pub should_capitalize: bool,

/// The singular form of the token name in the target language.
///
/// Example: "Dash", "Dollar", or "Token".
pub singular_form: String,

/// The plural form of the token name in the target language.
///
/// Example: "Dash", "Dollars", or "Tokens".
pub plural_form: String,
}
