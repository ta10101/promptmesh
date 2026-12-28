/**
 * Starts Holochain with the built hApp and serves the UI on localhost.
 *
 *   npm start                          one peer, http://localhost:8080
 *   npm start -- --name bob --port 8081
 *   npm run start:local                two peers on this computer, no internet needed
 *
 * Options: --name, --port, --bootstrap <url>, --relay <url>, --local-peers <n>
 * Data is stored in .sandbox/<name>. Run inside `nix develop`.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { AdminWebsocket, CellType, getSigningCredentials } from "@holochain/client";
import { build } from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const happ = path.join(root, "workdir/promptmesh.happ");
const APP_ID = "promptmesh";
const ORIGIN = "promptmesh-start";

const { values: args } = parseArgs({
  options: {
    name: { type: "string", default: "me" },
    port: { type: "string", default: "8080" },
    // Public test servers run for Holochain developers. Use your own for anything lasting.
    bootstrap: { type: "string", default: "https://dev-test-bootstrap2.holochain.org/" },
    relay: { type: "string", default: "https://use1-1.relay.n0.iroh-canary.iroh.link./" },
    "local-peers": { type: "string" },
  },
});

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1000);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

/** Starts a program and resolves with the first output that matches `ready`. */
function launch(command, commandArgs, ready, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { stdio: ["pipe", "pipe", "pipe"] });
    children.push(child);
    let output = "";
    const read = (chunk) => {
      output = (output + chunk).slice(-20_000);
      const match = output.match(ready);
      if (match) resolve(match);
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", () => reject(new Error(`Could not start ${command}. Run this inside "nix develop".`)));
    child.on("exit", (code) => {
      if (stopping) return;
      reject(new Error(`${command} stopped (code ${code}):\n${output}`));
      console.error(`${command} stopped.`);
      stop(1);
    });
    child.stdin.end(input);
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function startConductor(name, bootstrap, relay) {
  const dir = path.join(root, ".sandbox", name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const passFile = path.join(dir, "passphrase");
  if (!existsSync(passFile)) writeFileSync(passFile, randomBytes(24).toString("hex"), { mode: 0o600 });
  chmodSync(passFile, 0o600);

  const adminPort = await freePort();
  // JSON is valid YAML.
  const config = {
    data_root_path: dir,
    keystore: { type: "lair_server_in_proc", lair_root: path.join(dir, "ks") },
    admin_interfaces: [{ driver: { type: "websocket", port: adminPort, allowed_origins: ORIGIN } }],
    network: {
      bootstrap_url: bootstrap,
      relay_url: relay,
      advanced: { irohTransport: { relayAllowPlainText: relay.startsWith("http://") } },
    },
  };
  const configFile = path.join(dir, "conductor-config.yaml");
  writeFileSync(configFile, JSON.stringify(config, null, 2));
  await launch("holochain", ["--piped", "-c", configFile], /Conductor ready/, readFileSync(passFile));

  return AdminWebsocket.connect({
    url: new URL(`ws://127.0.0.1:${adminPort}`),
    wsClientOptions: { origin: ORIGIN },
  });
}

async function startPeer({ name, port, bootstrap, relay }, clientBundle) {
  const admin = await startConductor(name, bootstrap, relay);

  let app = (await admin.listApps({})).find((a) => a.installed_app_id === APP_ID);
  if (!app) {
    app = await admin.installApp({ source: { type: "path", value: happ }, installed_app_id: APP_ID });
    await admin.enableApp({ installed_app_id: APP_ID });
  }
  const cell = app.cell_info.promptmesh.find((c) => c.type === CellType.Provisioned);
  const cellId = cell.value.cell_id;
  await admin.authorizeSigningCredentials(cellId);
  const { capSecret, keyPair, signingKey } = getSigningCredentials(cellId);

  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  const allowed_origins = hosts.map((h) => `http://${h}`).join(",");
  // Interfaces are saved by the conductor, so reuse the one from the last start.
  const key = (origins) => origins.split(",").sort().join();
  const saved = (await admin.listAppInterfaces()).find((i) => key(i.allowed_origins) === key(allowed_origins));
  const { port: appPort } = saved ?? (await admin.attachAppInterface({ port: await freePort(), allowed_origins }));

  const bytes = (value) => Array.from(value);
  const send = (res, status, type, body) =>
    res.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(body);

  const server = http.createServer(async (req, res) => {
    // /connection.json gives access to this peer, so only answer our own page.
    if (!hosts.includes(req.headers.host)) return send(res, 403, "text/plain", "Forbidden");
    try {
      if (req.url === "/") {
        send(res, 200, "text/html; charset=utf-8", readFileSync(path.join(root, "ui/index.html")));
      } else if (req.url === "/holochain.js") {
        send(res, 200, "text/javascript; charset=utf-8", clientBundle);
      } else if (req.url === "/connection.json") {
        const { token } = await admin.issueAppAuthenticationToken({ installed_app_id: APP_ID });
        const connection = {
          url: `ws://localhost:${appPort}`,
          token,
          cellId: cellId.map(bytes),
          credentials: {
            capSecret: bytes(capSecret),
            signingKey: bytes(signingKey),
            keyPair: {
              keyType: keyPair.keyType,
              publicKey: bytes(keyPair.publicKey),
              privateKey: bytes(keyPair.privateKey),
            },
          },
        };
        send(res, 200, "application/json", JSON.stringify(connection));
      } else {
        send(res, 404, "text/plain", "Not found");
      }
    } catch (error) {
      console.error(error);
      send(res, 500, "text/plain", "Holochain is not available");
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  console.log(`${name}: http://localhost:${port}`);
}

async function main() {
  if (!existsSync(happ)) throw new Error('The hApp is not built yet. Run "npm run build" first.');
  const port = Number(args.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("--port must be a port number.");
  if (!/^[\w-]+$/.test(args.name)) throw new Error("--name may only contain letters, digits, _ and -.");

  const bundle = await build({
    entryPoints: [path.join(root, "ui/holochain.js")],
    bundle: true,
    format: "esm",
    platform: "browser",
    // Only a fallback for old Node versions in blake2b-wasm. Browsers use atob.
    external: ["buffer"],
    minify: true,
    write: false,
    logLevel: "error",
  });
  const clientBundle = bundle.outputFiles[0].contents;

  let peers = [{ name: args.name, port, bootstrap: args.bootstrap, relay: args.relay }];
  if (args["local-peers"]) {
    const count = Number(args["local-peers"]);
    if (!Number.isInteger(count) || count < 1 || count > 5) throw new Error("--local-peers must be 1 to 5.");
    const [, address] = await launch("kitsune2-bootstrap-srv", ["--listen", "127.0.0.1:0"], /listening#([\d.]+:\d+)#/);
    const url = `http://${address}`;
    peers = Array.from({ length: count }, (_, i) => ({ name: `local-${i + 1}`, port: port + i, bootstrap: url, relay: url }));
  }
  for (const peer of peers) await startPeer(peer, clientBundle);
  console.log("Press Ctrl+C to stop.");
}

main().catch((error) => {
  console.error(error.message);
  stop(1);
});
