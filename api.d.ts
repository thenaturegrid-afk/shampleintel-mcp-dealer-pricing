import type { InventoryRow } from "./schemas.js";
export declare class SafeApiError extends Error {
}
export type ApiConfig = {
    origin: string;
    key: string;
};
export declare function apiConfig(env?: NodeJS.ProcessEnv): ApiConfig;
/** Use the Pro-gated MCP endpoint, not the free REST route, so stdio is no quota/auth bypass. */
export declare function validateRows(rows: InventoryRow[], config: ApiConfig, fetcher?: typeof fetch, timeoutMs?: number): Promise<Record<string, unknown>>;
