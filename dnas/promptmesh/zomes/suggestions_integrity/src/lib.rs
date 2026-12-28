use hdi::prelude::*;

#[hdk_entry_helper]
#[derive(Clone)]
pub struct Suggestion {
    pub prompt_hash: ActionHash,
    pub content: String,
    pub ai_model: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "type")]
#[hdk_entry_types]
#[unit_enum(UnitEntryTypes)]
pub enum EntryTypes {
    Suggestion(Suggestion),
}

#[derive(Serialize, Deserialize)]
#[hdk_link_types]
pub enum LinkTypes {
    PromptToSuggestions,
    AgentToSuggestions,
}

fn validate_suggestion(suggestion: Suggestion) -> ValidateCallbackResult {
    if suggestion.content.is_empty() {
        return ValidateCallbackResult::Invalid("Suggestion content cannot be empty".into());
    }
    ValidateCallbackResult::Valid
}

#[hdk_extern]
pub fn validate(op: Op) -> ExternResult<ValidateCallbackResult> {
    match op.flattened::<EntryTypes, LinkTypes>()? {
        FlatOp::CreateEntry(
            OpEntry::CreateEntry { app_entry, .. } | OpEntry::UpdateEntry { app_entry, .. },
        ) => match app_entry {
            EntryTypes::Suggestion(suggestion) => Ok(validate_suggestion(suggestion)),
        },
        _ => Ok(ValidateCallbackResult::Valid),
    }
}
