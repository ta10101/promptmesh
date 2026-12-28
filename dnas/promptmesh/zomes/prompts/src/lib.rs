use hdk::prelude::*;
use prompts_integrity::*;

/// The shared address that every prompt is linked from.
fn all_prompts_hash() -> ExternResult<EntryHash> {
    Path::from("all_prompts").path_entry_hash()
}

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
pub struct CreatePromptInput {
    pub title: String,
    pub content: String,
    pub tags: Vec<String>,
}

#[hdk_extern]
pub fn create_prompt(input: CreatePromptInput) -> ExternResult<ActionHash> {
    let prompt = Prompt {
        title: input.title,
        content: input.content,
        tags: input.tags,
    };
    let action_hash = create_entry(&EntryTypes::Prompt(prompt))?;

    create_link(
        all_prompts_hash()?,
        action_hash.clone(),
        LinkTypes::AllPrompts,
        (),
    )?;

    let agent = agent_info()?.agent_initial_pubkey;
    create_link(
        agent,
        action_hash.clone(),
        LinkTypes::AgentToPrompts,
        (),
    )?;

    Ok(action_hash)
}

#[hdk_extern]
pub fn get_prompt(action_hash: ActionHash) -> ExternResult<Option<Record>> {
    get(action_hash, GetOptions::default())
}

#[hdk_extern]
pub fn get_all_prompts(_: ()) -> ExternResult<Vec<Record>> {
    linked_records(all_prompts_hash()?, LinkTypes::AllPrompts)
}

#[hdk_extern]
pub fn get_agent_prompts(agent: AgentPubKey) -> ExternResult<Vec<Record>> {
    linked_records(agent, LinkTypes::AgentToPrompts)
}
