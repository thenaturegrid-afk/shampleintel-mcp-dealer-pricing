import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type ApiConfig } from "./api.js";
type Dependencies = {
    config?: () => ApiConfig;
    fetcher?: typeof fetch;
    timeoutMs?: number;
};
export declare function createServer(dependencies?: Dependencies): McpServer;
export {};
