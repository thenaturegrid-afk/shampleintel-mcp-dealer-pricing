import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const key = `si_live_${"s".repeat(43)}`; // Synthetic test fixture only.
const entry = fileURLToPath(new URL("../dist/index.js", import.meta.url));
async function connect(t, env = {}) {
  const client = new Client({ name: "local-fixture-client", version: "1.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry], env, stderr: "pipe" });
  let stderr = "", stdout = "";
  transport.stderr.on("data", chunk => { stderr += chunk; });
  // SDK parsing itself will fail if the process writes banners/non-protocol text.
  t.after(async () => {
    await client.close();
    assert.ok(!stderr.includes(key), "stderr must not expose the key");
    assert.equal(stderr, "", "no successful-operation logging to stderr");
  });
  await client.connect(transport);
  // Capture parsed protocol as well as checking successful SDK interoperation.
  const prior = transport.onmessage;
  transport.onmessage = message => { stdout += JSON.stringify(message); prior?.(message); };
  return { client, output: () => stdout };
}

test("real SDK stdio initialize/list/ping work without credentials or network calls", async t => {
  const { client } = await connect(t);
  assert.equal(client.getServerVersion().name, "@shampleintel/mcp-dealer-pricing");
  await client.ping();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["audit_upc_feed", "verify_distributor_quote"]);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(tool.annotations.idempotentHint, false);
  }
  const error = await client.callTool({ name: "verify_distributor_quote", arguments: { upc: "012345678905" } });
  assert.equal(error.isError, true);
  assert.match(error.content[0].text, /SHAMPLE_INTEL_API_KEY/);
});

test("both stdio tools call local protected mock and invalid input never makes an API call", async t => {
  const requests = [];
  const mock = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    requests.push({ path: req.url, authorization: req.headers.authorization, body });
    const rows = body.params.arguments.rows;
    if (rows[0]?.sku === "REVOKED") {
      res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ error: `private:${key}` }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      jsonrpc: "2.0", id: body.id, result: { structuredContent: {
        scope: "inventory:validate", report: { summary: { totalRows: rows.length }, findings: [], repairs: [], preview: rows },
        usage: { used: requests.length, limit: 5000, period: "2026-11" },
      } },
    }));
  });
  await new Promise(resolve => mock.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => mock.close(resolve)));
  const { client, output } = await connect(t, {
    SHAMPLE_INTEL_API_KEY: key, SHAMPLE_INTEL_API_URL: `http://127.0.0.1:${mock.address().port}`,
  });
  await client.listTools();
  assert.equal(requests.length, 0, "discovery does not consume quota");
  const single = await client.callTool({ name: "verify_distributor_quote", arguments: {
    upc: "012345678905", cost: "12.50", quantity: "-2",
  } });
  assert.equal(single.isError, undefined);
  assert.equal(single.structuredContent.report.preview[0].upc, "012345678905");
  assert.equal(single.structuredContent.report.preview[0].quantity, "-2");
  const batch = await client.callTool({ name: "audit_upc_feed", arguments: {
    rows: Array.from({ length: 100 }, (_, n) => ({ sku: `FICT-${n}`, upc: "012345678905" })),
  } });
  assert.equal(batch.structuredContent.report.summary.totalRows, 100);
  assert.equal(requests.length, 2);
  for (const request of requests) {
    assert.equal(request.path, "/api/mcp");
    assert.equal(request.authorization, `Bearer ${key}`);
    assert.equal(request.body.params.name, "validate_inventory");
  }
  for (const [name, args] of [
    ["verify_distributor_quote", { upc: 12345678905 }],
    ["verify_distributor_quote", { upc: "012345678905", privateCatalog: true }],
    ["verify_distributor_quote", {}],
    ["verify_distributor_quote", { title: "x".repeat(501) }],
    ["audit_upc_feed", { rows: [] }],
    ["audit_upc_feed", { rows: Array.from({ length: 101 }, () => ({ sku: "FICT" })) }],
    ["audit_upc_feed", { rows: [{ sku: "FICT", marketPrice: 10 }] }],
    ["audit_upc_feed", { rows: [{ sku: "FICT" }], url: "https://private.example/feed.csv" }],
    ["unknown_tool", {}],
  ]) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, true, `invalid input must fail: ${name}`);
  }
  assert.equal(requests.length, 2, "invalid input never consumes quota");
  const revoked = await client.callTool({ name: "verify_distributor_quote", arguments: { sku: "REVOKED" } });
  assert.equal(revoked.isError, true);
  assert.match(revoked.content[0].text, /revoked/);
  assert.ok(!output().includes(key), "stdout must not expose the configured key");
});
