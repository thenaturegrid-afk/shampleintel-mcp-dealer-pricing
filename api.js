import { randomUUID } from "node:crypto";
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;
export class SafeApiError extends Error {
}
export function apiConfig(env = process.env) {
    const key = env.SHAMPLE_INTEL_API_KEY ?? "";
    if (!/^si_live_[\w-]{43}$/.test(key)) {
        throw new SafeApiError("Configure SHAMPLE_INTEL_API_KEY with a personal Pro API key in the client's secure environment.");
    }
    let base;
    try {
        base = new URL(env.SHAMPLE_INTEL_API_URL ?? "https://shampleintel.com");
    }
    catch {
        throw new SafeApiError("SHAMPLE_INTEL_API_URL must be an HTTPS origin (loopback HTTP is allowed for local testing).");
    }
    const localHttp = base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
    if (base.username || base.password || base.search || base.hash || base.pathname !== "/" ||
        (base.protocol !== "https:" && !localHttp)) {
        throw new SafeApiError("Use an HTTPS origin without credentials, paths, queries, or fragments; HTTP is allowed only on loopback.");
    }
    return { origin: base.origin, key };
}
async function boundedJson(response) {
    if (!response.headers.get("content-type")?.toLowerCase().includes("application/json") ||
        Number(response.headers.get("content-length") ?? 0) > MAX_RESPONSE_BYTES || !response.body) {
        await response.body?.cancel().catch(() => { });
        throw new SafeApiError("The API returned an unsupported or oversized response.");
    }
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    try {
        while (true) {
            const part = await reader.read();
            if (part.done)
                break;
            bytes += part.value.byteLength;
            if (bytes > MAX_RESPONSE_BYTES)
                throw new SafeApiError("The API response exceeded the 1 MB safety limit.");
            chunks.push(part.value);
        }
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    }
    finally {
        await reader.cancel().catch(() => { });
    }
}
const statusMessage = (status) => {
    if (status === 401)
        return "The API key is invalid, revoked, or belongs to an inactive account.";
    if (status === 403)
        return "MCP access requires a verified active Dealer Pro subscription.";
    if (status === 429)
        return "The shared account allowance or request limit has been reached. Check usage before retrying.";
    if (status === 400 || status === 422)
        return "The API rejected the submitted inventory fields. Check the tool schema.";
    if (status === 404 || status === 405)
        return "The MCP API route is unavailable at this origin; confirm this version has been published.";
    if (status === 503)
        return "The API is temporarily unavailable. No successful check was confirmed.";
    return `The API did not confirm a check (HTTP ${status}).`;
};
/** Use the Pro-gated MCP endpoint, not the free REST route, so stdio is no quota/auth bypass. */
export async function validateRows(rows, config, fetcher = fetch, timeoutMs = 30000) {
    const id = randomUUID();
    const body = JSON.stringify({
        jsonrpc: "2.0", id, method: "tools/call",
        params: { name: "validate_inventory", arguments: { rows } },
    });
    if (Buffer.byteLength(body) > MAX_REQUEST_BYTES)
        throw new SafeApiError("Submitted rows exceed the 64 KB request limit. Send a smaller batch.");
    try {
        // Stateless JSON-only server: a single tools/call is sufficient. Never retry
        // automatically: a timeout could follow a charged call and burn quota twice.
        const response = await fetcher(new URL("/api/mcp", config.origin), {
            method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs),
            headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", Accept: "application/json" },
            body,
        });
        if (!response.ok) {
            await response.body?.cancel().catch(() => { });
            throw new SafeApiError(statusMessage(response.status));
        }
        const value = await boundedJson(response);
        const result = value?.result, data = result?.structuredContent;
        if (value?.jsonrpc !== "2.0" || value.id !== id || value.error || result?.isError ||
            data?.scope !== "inventory:validate" || !data?.report?.summary ||
            !Array.isArray(data.report.findings) || !Array.isArray(data.report.preview) || !data?.usage) {
            throw new SafeApiError("The API returned an unexpected result. No valid quality report was confirmed.");
        }
        // Provider errors are never echoed. Also remove the configured key if an
        // upstream response accidentally includes it in a successful payload.
        return JSON.parse(JSON.stringify({
            report: data.report, usage: data.usage, scope: data.scope,
            disclaimer: "Data quality only. No pricing, buying advice, or catalog lookup.",
        }).replaceAll(config.key, "[redacted]"));
    }
    catch (error) {
        if (error instanceof SafeApiError)
            throw error;
        throw new SafeApiError("The API request failed or timed out. Check origin, connectivity, and account usage before retrying.");
    }
}
//# sourceMappingURL=api.js.map