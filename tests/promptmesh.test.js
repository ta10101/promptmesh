import path from "node:path";
import { fileURLToPath } from "node:url";
import { decode } from "@msgpack/msgpack";
import { dhtSync, runScenario } from "@holochain-open-dev/tryorama";
import { expect, test } from "vitest";

const happ = path.join(path.dirname(fileURLToPath(import.meta.url)), "../workdir/promptmesh.happ");
const player = { appBundleSource: { type: "path", value: happ } };

const call = (peer, zome_name, fn_name, payload = null) =>
  peer.appWs.callZome({ role_name: "promptmesh", zome_name, fn_name, payload });
const entryOf = (record) => decode(record.entry.Present.entry);

test("two peers share prompts and suggestions", async () => {
  await runScenario(async (scenario) => {
    const [alice, bob] = await scenario.addPlayersWithApps([player, player]);
    await scenario.shareAllAgents();
    const dna = alice.cells[0].cell_id[0];
    const sync = () => dhtSync([alice, bob], dna, 200, 60_000);

    const prompt = { title: "Black holes", content: "Explain them simply.", tags: ["science"] };
    const hash = await call(alice, "prompts", "create_prompt", prompt);
    // Same text from another peer must stay a separate prompt.
    const bobsHash = await call(bob, "prompts", "create_prompt", prompt);
    await sync();

    const seenByBob = await call(bob, "prompts", "get_all_prompts");
    expect(seenByBob.map(entryOf)).toEqual([prompt, prompt]);
    expect(entryOf(await call(bob, "prompts", "get_prompt", hash))).toEqual(prompt);
    const byAlice = await call(bob, "prompts", "get_agent_prompts", alice.agentPubKey);
    expect(byAlice.map((r) => r.signed_action.hashed.hash)).toEqual([hash]);

    const suggestion = { prompt_hash: hash, content: "Add an analogy.", ai_model: null };
    await call(bob, "suggestions", "create_suggestion", suggestion);
    await sync();

    const seenByAlice = await call(alice, "suggestions", "get_suggestions_for_prompt", hash);
    expect(seenByAlice.map((r) => entryOf(r).content)).toEqual(["Add an analogy."]);
    expect(await call(alice, "suggestions", "get_suggestions_for_prompt", bobsHash)).toEqual([]);
    expect(await call(alice, "suggestions", "get_agent_suggestions", bob.agentPubKey)).toHaveLength(1);
  });
});

test("empty prompts and suggestions are rejected", async () => {
  await runScenario(async (scenario) => {
    const [alice] = await scenario.addPlayersWithApps([player]);
    const prompt = { title: "Title", content: "Text", tags: [] };
    await expect(call(alice, "prompts", "create_prompt", { ...prompt, title: "" })).rejects.toThrow(/title cannot be empty/);
    await expect(call(alice, "prompts", "create_prompt", { ...prompt, content: "" })).rejects.toThrow(/content cannot be empty/);
    const prompt_hash = await call(alice, "prompts", "create_prompt", prompt);
    await expect(
      call(alice, "suggestions", "create_suggestion", { prompt_hash, content: "", ai_model: null }),
    ).rejects.toThrow(/Suggestion content cannot be empty/);
  });
});
