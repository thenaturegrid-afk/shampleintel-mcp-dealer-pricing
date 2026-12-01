import test from "node:test";
import assert from "node:assert/strict";
import { apiConfig, validateRows } from "../dist/api.js";

// Synthetic fixture, never an actual personal key.
const key = `si_live_${"x".repeat(43)}`;
const config = { key, origin: "http://127.0.0.1:54321" };
const json = value => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
function success(id, extra = {}) {
  return { jsonrpc: "2.0", id, result: { structuredContent: {
    report: { summary: { totalRows: 1 }, findings: [], preview: [{ UPC: "012345678905" }], ...extra },
    scope: "inventory:validate", usage: { used: 1, limit: 5000, period: "2026-11" },
  } } };
}

test("configuration defaults safely and validates both key and origin", () => {
  assert.deepEqual(apiConfig({ SHAMPLE_INTEL_API_KEY: key }), { key, origin: "https://shampleintel.com" });
  for (const origin of ["http://example.com", "file:///etc/passwd", "https://user:password@example.com",
    "https://example.com/path", "https://example.com/?key=x", "https://example.com/#x", "broken"]) {
    assert.throws(() => apiConfig({ SHAMPLE_INTEL_API_KEY: key, SHAMPLE_INTEL_API_URL: origin }), /origin|HTTPS/);
  }
  for (const origin of ["http://localhost:5010", "http://127.0.0.1:5010", "http://[::1]:5010", "https://approved-preview.example"]) {
    assert.equal(apiConfig({ SHAMPLE_INTEL_API_KEY: key, SHAMPLE_INTEL_API_URL: origin }).origin, origin);
  }
  assert.throws(() => apiConfig({}), /SHAMPLE_INTEL_API_KEY/);
  assert.throws(() => apiConfig({ SHAMPLE_API_KEY: key }), /SHAMPLE_INTEL_API_KEY/);
});

test("request preserves zero-prefixed strings and forwards only to protected MCP", async () => {
  let calls = 0;
  const result = await validateRows([{ upc: "012345678905", cost: "0.50", quantity: "-3" }], config, async (url, options) => {
    calls++;
    assert.equal(String(url), `${config.origin}/api/mcp`);
    assert.equal(options.headers.Authorization, `Bearer ${key}`);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Accept, "application/json");
    const request = JSON.parse(options.body);
    assert.equal(request.params.name, "validate_inventory");
    assert.deepEqual(request.params.arguments.rows, [{ upc: "012345678905", cost: "0.50", quantity: "-3" }]);
    return json(success(request.id));
  });
  assert.equal(calls, 1);
  assert.equal(result.report.preview[0].UPC, "012345678905");
});

test("all HTTP errors are safe, specific, and never automatically retried", async () => {
  for (const [status, message] of [[400, /fields/], [401, /revoked/], [403, /Pro/], [404, /published/],
    [405, /published/], [429, /allowance/], [500, /HTTP 500/], [503, /unavailable/]]) {
    let calls = 0;
    await assert.rejects(validateRows([{ sku: "TEST" }], config, async () => {
      calls++;
      return new Response(`private-error:${key}`, { status });
    }), error => message.test(error.message) && !error.message.includes(key));
    assert.equal(calls, 1);
  }
});

test("wrong IDs, JSON-RPC errors, HTML, malformed JSON, and unsupported results are rejected", async () => {
  const factories = [
    () => json(success("wrong-id")),
    () => json({ jsonrpc: "2.0", id: 1, error: { message: key } }),
    () => new Response(`<html>${key}</html>`, { headers: { "Content-Type": "text/html" } }),
    () => new Response(`not-json:${key}`, { headers: { "Content-Type": "application/json" } }),
    () => json({ scope: "inventory:validate", report: { summary: {} } }),
    () => new Response("{}", { headers: { "Content-Type": "application/json", "Content-Length": "2000000" } }),
  ];
  for (const response of factories) {
    await assert.rejects(validateRows([{ sku: "TEST" }], config, async () => response()),
      error => !error.message.includes(key));
  }
});

test("actual streaming response cap and request cap do not depend on content-length", async () => {
  await assert.rejects(validateRows([{ sku: "TEST" }], config, async () =>
    new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024 + 1));
      controller.close();
    } }), { headers: { "Content-Type": "application/json" } })), /1 MB/);
  let calls = 0;
  await assert.rejects(validateRows(Array.from({ length: 100 }, () => ({
    sku: "A".repeat(150), title: "B".repeat(500), upc: "C".repeat(150),
  })), config, async () => { calls++; throw new Error("must not call"); }), /64 KB/);
  assert.equal(calls, 0);
});

test("timeouts and network failures never expose the provider or credential details", async () => {
  await assert.rejects(validateRows([{ sku: "TEST" }], config, async (_url, options) =>
    new Promise((_resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("test safeguard")), 1000);
      options.signal.addEventListener("abort", () => { clearTimeout(timer); reject(new Error(`network:${key}`)); }, { once: true });
    }), 10), error => /timed out/.test(error.message) && !error.message.includes(key));
  await assert.rejects(validateRows([{ sku: "TEST" }], config, async () => {
    throw new Error(`failed redirect:${key}`);
  }), error => /failed or timed out/.test(error.message) && !error.message.includes(key));
});

test("unexpected root fields and an accidentally returned key are not exposed", async () => {
  const result = await validateRows([{ sku: "TEST" }], config, async (_url, options) => {
    const response = success(JSON.parse(options.body).id, { preview: [{ SKU: key }] });
    response.privateSecret = key;
    return json(response);
  });
  assert.ok(!JSON.stringify(result).includes(key));
  assert.equal(result.report.preview[0].SKU, "[redacted]");
  assert.equal(result.privateSecret, undefined);
});
