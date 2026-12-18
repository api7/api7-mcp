import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import axios from "axios";

async function listen(t, server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return "127.0.0.1:" + server.address().port;
}

async function dashboard(t, handler, san = "IP:127.0.0.1") {
  const dir = mkdtempSync(join(tmpdir(), "api7-mcp-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const ca = join(dir, "cert.pem");
  const key = join(dir, "key.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=dashboard", "-addext", "subjectAltName=" + san,
    "-keyout", key, "-out", ca,
  ], { stdio: "ignore" });
  const server = https.createServer({
    cert: readFileSync(ca), key: readFileSync(key),
  }, handler);
  return { url: "https://" + await listen(t, server), ca };
}

async function connect(t, env) {
  const client = new Client({ name: "test", version: "1" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ["dist/index.js"],
    env: { TOKEN: "dashboard-only", NO_PROXY: "*", ...env },
    stderr: "ignore",
  }));
  return {
    services: () => client.callTool({
      name: "get_resource",
      arguments: { publishedService: { gateway_group_id: "test" } },
    }),
    gateway: async (...requests) => {
      const result = await client.callTool({
        name: "send_request_to_gateway", arguments: { requests },
      });
      return JSON.parse(result.content[0].text).results;
    },
  };
}

test("loading the Dashboard client leaves shared Axios defaults unchanged", async () => {
  process.env.TOKEN = "dashboard-only";
  process.env.DASHBOARD_URL = "https://127.0.0.1";
  delete process.env.DASHBOARD_CA_FILE;
  const { baseURL, httpsAgent, headers } = axios.defaults;
  const common = { ...headers.common };
  await import("../dist/request.js");
  assert.equal(axios.defaults.baseURL, baseURL);
  assert.equal(axios.defaults.httpsAgent, httpsAgent);
  assert.deepEqual(axios.defaults.headers.common, common);
});

test("Dashboard verifies trust and hostname unless explicitly disabled", async (t) => {
  const { url, ca } = await dashboard(t, (_, res) => res.end("{}"), "DNS:wrong.test");
  for (const options of [{}, { DASHBOARD_TLS_SKIP_VERIFY: "TRUE" }, { DASHBOARD_CA_FILE: ca }]) {
    const client = await connect(t, { DASHBOARD_URL: url, ...options });
    assert.equal((await client.services()).isError, true);
  }
});

for (const setting of ["DASHBOARD_CA_FILE", "DASHBOARD_TLS_SKIP_VERIFY"]) {
  test(setting + " applies only to Dashboard", async (t) => {
    const { url, ca } = await dashboard(t, (req, res) => {
      res.end(JSON.stringify({ key: req.headers["x-api-key"] }));
    });
    const client = await connect(t, {
      DASHBOARD_URL: url, GATEWAY_URL: url,
      [setting]: setting === "DASHBOARD_CA_FILE" ? ca : "true",
    });
    const result = await client.services();
    assert.deepEqual(JSON.parse(result.content[0].text), { key: "dashboard-only" });
    const [gateway] = await client.gateway({ method: "GET", path: "/status" });
    assert.equal(gateway.status, 503);
  });
}

test("Gateway receives only caller credentials and Dashboard never follows redirects", async (t) => {
  const keys = [];
  const gateway = "http://" + await listen(t, http.createServer((req, res) => {
    keys.push(req.headers["x-api-key"]);
    res.end("{}");
  }));
  const { url, ca } = await dashboard(t, (_, res) => {
    res.writeHead(302, { Location: gateway });
    res.end();
  });
  const client = await connect(t, {
    DASHBOARD_URL: url, DASHBOARD_CA_FILE: ca, GATEWAY_URL: gateway,
  });
  await client.gateway({ method: "GET", path: "/" });
  await client.gateway({ method: "GET", path: "/", headers: { "X-API-KEY": "custom" } });
  assert.deepEqual(keys, [undefined, "custom"]);
  assert.equal((await client.services()).isError, true);
  assert.equal(keys.length, 2);
});

test("conflicting Dashboard TLS options stop startup", () => {
  const result = spawnSync(process.execPath, ["dist/index.js"], {
    env: { DASHBOARD_CA_FILE: "unused.pem", DASHBOARD_TLS_SKIP_VERIFY: "true" },
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DASHBOARD_CA_FILE.*DASHBOARD_TLS_SKIP_VERIFY/);
});

test("a request path cannot replace a missing Gateway URL", async (t) => {
  const url = "http://" + await listen(t, http.createServer((_, res) => res.end("{}")));
  const client = await connect(t, { DASHBOARD_URL: url });
  const [result] = await client.gateway({ method: "GET", path: url });
  assert.match(result.data.error, /GATEWAY_URL/);
});

test("Gateway defaults to JSON and respects a caller's content type", async (t) => {
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    res.end(JSON.stringify({ type: req.headers["content-type"], body }));
  });
  const client = await connect(t, { GATEWAY_URL: "http://" + await listen(t, server) });
  const request = { method: "POST", path: "/", data: '{"name":"test"}' };
  const [json, custom] = await client.gateway(request, {
    ...request, headers: { "content-type": "text/plain" },
  });
  assert.deepEqual(json.data, { type: "application/json", body: request.data });
  assert.deepEqual(custom.data, { type: "text/plain", body: request.data });
});
