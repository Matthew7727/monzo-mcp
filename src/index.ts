/**
 * MCP (Model Context Protocol) is an open standard for connecting AI
 * assistants to tools and data sources.
 *
 * This server uses the 'stdio' transport — it communicates with Claude Desktop
 * over stdin/stdout.
 *
 * Claude Desktop spawns this server as a child process when you add it to your
 * claude_desktop_config.json.
 *
 * The server advertises its tools via the MCP 'tools/list' RPC method, and
 * Claude calls them via 'tools/call'.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { MonzoClient } from "./monzo-client.js";
import { registerAccountTools } from "./tools/accounts.js";
import { registerTransactionTools } from "./tools/transactions.js";
import { registerPotTools } from "./tools/pots.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = dirname(currentFile);
const projectRoot = resolve(currentDirectory, "..");

dotenv.config({ path: resolve(projectRoot, ".env") });

const server = new McpServer({
  name: "monzo-mcp",
  version: "0.1.0",
});

const client = new MonzoClient();
registerAccountTools(server, client);
registerTransactionTools(server, client);
registerPotTools(server, client);

const transport = new StdioServerTransport();

try {
  await server.connect(transport);
} catch (error) {
  console.error("Failed to start monzo-mcp:", error);
  process.exit(1);
}
