# PromptMesh

[![CI](https://github.com/ta10101/promptmesh/actions/workflows/ci.yml/badge.svg)](https://github.com/ta10101/promptmesh/actions/workflows/ci.yml)

P2P AI prompt relay built on Holochain. Share prompts across a decentralized mesh of peers, collect crowd-sourced improvements, and relay the aggregated result to a local or remote LLM — no central server required.

> **Status: prototype.** Runs on Holochain 0.7.3. Automated tests cover two peers sharing prompts and suggestions.

![PromptMesh with two example prompts, and suggestions from another peer for the selected one](docs/screenshot.jpg)

## How it works

1. **Post** a prompt to the DHT
2. **Peers** add suggestions and improvements (stored as linked entries)
3. **Relay** — your node aggregates peer suggestions and sends them to an LLM, then posts the refined result back to the mesh

## Structure

```
dnas/promptmesh/
  zomes/
    prompts_integrity/      # entry and link types, validation
    prompts/                # create_prompt, get_prompt, get_all_prompts, get_agent_prompts
    suggestions_integrity/
    suggestions/            # create_suggestion, get_suggestions_for_prompt, get_agent_suggestions
workdir/happ.yaml
ui/index.html
scripts/start.mjs           # starts Holochain and serves the UI
tests/                      # two-peer tests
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
4. Set **Model** to a model you have pulled. The LLM bar defaults to **Ollama / llama3** — start relaying prompts immediately

---

## Peer-to-peer setup

You need Linux, macOS or Windows with WSL2, and [Nix](https://nixos.org/download/) with flakes enabled. The first `nix develop` downloads Holochain and the other tools.

```bash
git clone https://github.com/ta10101/promptmesh
cd promptmesh
nix develop --accept-flake-config
npm ci
npm run build
```

**Try it on one computer.** This starts two peers that only talk to each other:

```bash
npm run start:local
```

Open http://localhost:8080 and http://localhost:8081. Post a prompt in one and press **Refresh** in the other.

**Join other peers over the internet:**

```bash
npm start
```

Open http://localhost:8080. Peers find each other through Holochain's public test servers, which may change or disappear. Use your own with `npm start -- --bootstrap <url> --relay <url>`.

Good to know:

- Everything you post is visible to all peers and cannot be reliably deleted.
- Open the UI through the address above. Opening `ui/index.html` as a file gives demo mode.
- Your identity and data are stored in `.sandbox/`. Delete that folder to start over, which you also need to do after changing the zomes.

Run the tests with `npm test` after `npm run build`.

---

## LLM options

| Provider | Setup | API Key needed |
|---|---|---|
| Ollama (default) | Install Ollama + `ollama pull llama3` | No |
| Anthropic | — | Yes (console.anthropic.com) |
| OpenAI | — | Yes (platform.openai.com) |

Switch providers in the LLM bar at the top of the UI. Your API key is not saved. It is sent only to the provider you choose, together with the prompt and its suggestions.

## License

[MIT](LICENSE)
