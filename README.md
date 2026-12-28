# PromptMesh

P2P AI prompt relay built on Holochain. Share prompts across a decentralized mesh of peers, collect crowd-sourced improvements, and relay the aggregated result to a local or remote LLM — no central server required.

> **Status: old prototype.** The UI works on its own with a local or hosted LLM. The peer-to-peer part was written for Holochain 0.3 and **does not build at the moment**: there is no `Cargo.lock`, so newer dependencies break the build, and `dna.yaml` lacks the `origin_time` field that Holochain 0.3 requires.

## How it works

1. **Post** a prompt to the DHT
2. **Peers** add suggestions and improvements (stored as linked entries)
3. **Relay** — your node aggregates peer suggestions and sends them to an LLM, then posts the refined result back to the mesh

## Structure

```
dnas/promptmesh/
  zomes/
    prompts_integrity/   # entry + link types, validation
    prompts/             # create_prompt, get_all_prompts, get_agent_prompts
    suggestions_integrity/
    suggestions/         # create_suggestion, get_suggestions_for_prompt
workdir/happ.yaml
ui/index.html
```

---

## Quick start — UI only (any OS)

You can use the UI and AI relay without Holochain running. It falls back to demo mode automatically.

1. Install [Ollama](https://ollama.com) and pull a model:
   ```bash
   ollama pull llama3
   ```

2. Start Ollama with CORS enabled (required for browser access):
   ```bash
   # macOS / Linux
   OLLAMA_ORIGINS=* ollama serve

   # Windows — set in System Environment Variables, then restart Ollama
   # Variable: OLLAMA_ORIGINS   Value: *
   ```

3. Open `ui/index.html` in your browser
4. The LLM bar defaults to **Ollama / llama3** — start relaying prompts immediately

---

## Peer-to-peer setup (not working yet)

These are the intended steps, on Linux, macOS or Windows with WSL2. The build step fails until the problems under **Status** are fixed.

```bash
git clone https://github.com/ta10101/promptmesh
cd promptmesh
nix develop "github:holochain/holonix?ref=main-0.3"
cargo build --release --target wasm32-unknown-unknown
hc dna pack dnas/promptmesh/workdir
hc app pack workdir
hc sandbox generate workdir/promptmesh.happ --run=8888
```

`ui/index.html` connects to the conductor at `ws://localhost:8888`. Without one it uses demo data.

---

## LLM options

| Provider | Setup | API Key needed |
|---|---|---|
| Ollama (default) | Install Ollama + `ollama pull llama3` | No |
| Anthropic | — | Yes (console.anthropic.com) |
| OpenAI | — | Yes (platform.openai.com) |

Switch providers in the LLM bar at the top of the UI.
