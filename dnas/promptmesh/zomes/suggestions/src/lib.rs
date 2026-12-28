use hdk::prelude::*;
use suggestions_integrity::*;

/// Loads the records that the links point to. Records that have not arrived yet are left out.
fn linked_records(base: impl Into<AnyLinkableHash>, link_type: LinkTypes) -> ExternResult<Vec<Record>> {
    let links = get_links(LinkQuery::try_new(base, link_type)?, GetStrategy::default())?;
    let mut records = Vec::new();
    for link in links {
        if let Some(hash) = link.target.into_action_hash() {
            if let Some(record) = get(hash, GetOptions::default())? {
                records.push(record);
            }
        }
    }
    Ok(records)
}

#[derive(Serialize, Deserialize, Debug)]
pub struct CreateSuggestionInput {
    pub prompt_hash: ActionHash,
    pub content: String,
    pub ai_model: Option<String>,
}

#[hdk_extern]
pub fn create_suggestion(input: CreateSuggestionInput) -> ExternResult<ActionHash> {
    let suggestion = Suggestion {
        prompt_hash: input.prompt_hash.clone(),
        content: input.content,
        ai_model: input.ai_model,
    };
    let action_hash = create_entry(&EntryTypes::Suggestion(suggestion))?;

    create_link(
        input.prompt_hash,
        action_hash.clone(),
        LinkTypes::PromptToSuggestions,
        (),
    )?;

    let agent = agent_info()?.agent_initial_pubkey;
    create_link(
        agent,
        action_hash.clone(),
        LinkTypes::AgentToSuggestions,
        (),
    )?;

    Ok(action_hash)
}

#[hdk_extern]
pub fn get_suggestions_for_prompt(prompt_hash: ActionHash) -> ExternResult<Vec<Record>> {
    linked_records(prompt_hash, LinkTypes::PromptToSuggestions)
}

#[hdk_extern]
pub fn get_agent_suggestions(agent: AgentPubKey) -> ExternResult<Vec<Record>> {
    linked_records(agent, LinkTypes::AgentToSuggestions)
}
