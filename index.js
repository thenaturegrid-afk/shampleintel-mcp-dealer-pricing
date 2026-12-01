#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
const server = createServer();
const shutdown = async () => { await server.close(); process.exit(0); };
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
try {
    await server.connect(new StdioServerTransport());
}
catch {
    // stdout is exclusively SDK protocol traffic; never print config or errors.
    process.stderr.write("Shample Intel MCP could not start. Check the Node version and client transport.\n");
    process.exitCode = 1;
}
//# sourceMappingURL=index.js.map